//! Servidor JSON-RPC 2.0 del protocolo 1: un mensaje por línea en stdin y stdout.

use crate::error::Error;
use serde::de::DeserializeOwned;
use serde::{Deserialize, Serialize};
use serde_json::{Value, json};
use std::collections::{BTreeSet, HashMap};
use std::io::{self, BufRead, Write};
use std::path::{Path, PathBuf};
use std::sync::atomic::{AtomicU64, Ordering};
use std::sync::mpsc::{self, Sender};
use std::sync::{Arc, Mutex, OnceLock};
use std::thread::{self, JoinHandle};
use std::time::Duration;

/// Versión del protocolo que implementa este crate.
pub const PROTOCOLO: u64 = 1;
const ESPERA_SERVICIO: Duration = Duration::from_secs(60);

type Manejador = dyn Fn(&Contexto, Value) -> Result<Value, Error> + Send + Sync;

/// Datos que Core envía en `argos/iniciar`.
#[derive(Debug, Clone, Deserialize)]
pub struct Inicio {
    pub protocolo: u64,
    pub core: String,
    pub modulo: ModuloInfo,
    /// Carpeta propia del módulo: `~/.argos-core/datos/<id>`.
    pub datos: PathBuf,
}

#[derive(Debug, Clone, Deserialize)]
pub struct ModuloInfo {
    pub id: String,
    pub version: String,
}

/// Workspace activo en la interfaz cuando se hizo la petición.
#[derive(Debug, Clone, Serialize, Deserialize, PartialEq, Eq)]
pub struct Workspace {
    pub id: String,
    pub nombre: String,
    pub ruta: PathBuf,
}

#[derive(Deserialize)]
struct ContextoRecibido {
    ws: Option<Workspace>,
    permisos: BTreeSet<String>,
}

#[derive(Deserialize)]
struct Invocacion {
    contexto: ContextoRecibido,
    #[serde(default)]
    params: Value,
}

struct Canal {
    salida: Mutex<Box<dyn Write + Send>>,
    pendientes: Mutex<HashMap<String, Sender<Result<Value, Error>>>>,
    siguiente: AtomicU64,
    inicio: OnceLock<Inicio>,
}

impl Canal {
    fn enviar(&self, mensaje: &Value) {
        let mut salida = self.salida.lock().unwrap_or_else(|p| p.into_inner());
        // Si Core cerró el canal no hay a quién avisar: el proceso terminará al leer EOF.
        let _ = writeln!(salida, "{mensaje}");
        let _ = salida.flush();
    }

    fn pedir(&self, metodo: &str, params: Value) -> Result<Value, Error> {
        let id = format!("s{}", self.siguiente.fetch_add(1, Ordering::Relaxed));
        let (tx, rx) = mpsc::channel();
        self.pendientes
            .lock()
            .unwrap_or_else(|p| p.into_inner())
            .insert(id.clone(), tx);
        self.enviar(&json!({"jsonrpc":"2.0","id":id,"method":metodo,"params":params}));
        let respuesta = rx.recv_timeout(ESPERA_SERVICIO);
        self.pendientes
            .lock()
            .unwrap_or_else(|p| p.into_inner())
            .remove(&id);
        respuesta.unwrap_or_else(|_| Err(Error::new("core_sin_respuesta", "Core no respondió")))
    }
}

/// Contexto de una invocación: workspace, permisos y servicios de Core.
pub struct Contexto {
    ws: Option<Workspace>,
    permisos: BTreeSet<String>,
    canal: Arc<Canal>,
}

/// Emisor de eventos que sobrevive a la petición. Se puede clonar y mover a otros hilos.
#[derive(Clone)]
pub struct Emisor(Arc<Canal>);

impl Emisor {
    /// Envía un evento a la interfaz del módulo (`argos.escuchar`).
    pub fn emitir(&self, evento: &str, datos: impl Serialize) {
        let datos = serde_json::to_value(datos).unwrap_or(Value::Null);
        self.0.enviar(&json!({
            "jsonrpc": "2.0",
            "method": "argos/evento",
            "params": {"evento": evento, "datos": datos}
        }));
    }
}

impl Contexto {
    pub fn workspace(&self) -> Option<&Workspace> {
        self.ws.as_ref()
    }

    pub fn exigir_workspace(&self) -> Result<&Workspace, Error> {
        self.ws
            .as_ref()
            .ok_or_else(|| Error::new("sin_workspace", "Abre un workspace para usar esta función"))
    }

    pub fn tiene(&self, permiso: &str) -> bool {
        self.permisos.contains(permiso)
    }

    /// Falla con `permiso_denegado` si Core no concedió el permiso en este workspace.
    pub fn exigir(&self, permiso: &str) -> Result<(), Error> {
        if self.tiene(permiso) {
            Ok(())
        } else {
            Err(Error::permiso(permiso))
        }
    }

    /// Carpeta de datos propia del módulo.
    pub fn datos(&self) -> &Path {
        self.canal
            .inicio
            .get()
            .map(|i| i.datos.as_path())
            .unwrap_or_else(|| Path::new("."))
    }

    pub fn modulo(&self) -> Option<&ModuloInfo> {
        self.canal.inicio.get().map(|i| &i.modulo)
    }

    /// Envía un evento a la interfaz del módulo (`argos.escuchar`).
    pub fn emitir(&self, evento: &str, datos: impl Serialize) {
        self.emisor().emitir(evento, datos);
    }

    /// Canal para emitir eventos después de responder, por ejemplo desde un vigilante de
    /// archivos o una tarea larga en otro hilo.
    pub fn emisor(&self) -> Emisor {
        Emisor(self.canal.clone())
    }

    /// Lee un secreto propio del módulo del llavero de macOS. Requiere el permiso `secrets`.
    pub fn secreto(&self, clave: &str) -> Result<Option<String>, Error> {
        self.exigir("secrets")?;
        let v = self
            .canal
            .pedir("argos/secreto.leer", json!({ "clave": clave }))?;
        Ok(v.get("valor").and_then(Value::as_str).map(str::to_owned))
    }

    pub fn guardar_secreto(&self, clave: &str, valor: &str) -> Result<(), Error> {
        self.exigir("secrets")?;
        self.canal.pedir(
            "argos/secreto.guardar",
            json!({ "clave": clave, "valor": valor }),
        )?;
        Ok(())
    }

    pub fn borrar_secreto(&self, clave: &str) -> Result<(), Error> {
        self.exigir("secrets")?;
        self.canal
            .pedir("argos/secreto.borrar", json!({ "clave": clave }))?;
        Ok(())
    }
}

/// Métodos que expone el sidecar. Cada petición se atiende en su propio hilo.
#[derive(Default)]
pub struct Modulo {
    metodos: HashMap<String, Arc<Manejador>>,
}

impl Modulo {
    pub fn new() -> Self {
        Self::default()
    }

    /// Registra un método. `P` se deserializa desde los parámetros; si Core no envía
    /// parámetros se intenta con `null` y después con `{}`.
    pub fn metodo<P, R, F>(mut self, nombre: &str, f: F) -> Self
    where
        P: DeserializeOwned,
        R: Serialize,
        F: Fn(&Contexto, P) -> Result<R, Error> + Send + Sync + 'static,
    {
        assert!(
            !nombre.starts_with("argos/"),
            "El prefijo argos/ está reservado"
        );
        self.metodos.insert(
            nombre.to_owned(),
            Arc::new(move |ctx, params| {
                let p = match serde_json::from_value::<P>(params.clone()) {
                    Ok(p) => p,
                    Err(_) if params.is_null() => {
                        serde_json::from_value(json!({})).map_err(Error::parametros)?
                    }
                    Err(e) => return Err(Error::parametros(e)),
                };
                serde_json::to_value(f(ctx, p)?)
                    .map_err(|e| Error::new("respuesta", format!("Respuesta inválida: {e}")))
            }),
        );
        self
    }

    /// Atiende el protocolo por stdin y stdout hasta que Core cierre el canal.
    pub fn servir(self) -> io::Result<()> {
        self.servir_con(io::stdin().lock(), io::stdout())
    }

    /// Igual que [`Modulo::servir`] con flujos propios, para pruebas.
    pub fn servir_con<R: BufRead, W: Write + Send + 'static>(
        self,
        entrada: R,
        salida: W,
    ) -> io::Result<()> {
        let canal = Arc::new(Canal {
            salida: Mutex::new(Box::new(salida)),
            pendientes: Mutex::new(HashMap::new()),
            siguiente: AtomicU64::new(1),
            inicio: OnceLock::new(),
        });
        let metodos = Arc::new(self.metodos);
        let mut hilos: Vec<JoinHandle<()>> = Vec::new();
        for linea in entrada.lines() {
            let linea = linea?;
            if linea.trim().is_empty() {
                continue;
            }
            let Ok(mensaje) = serde_json::from_str::<Value>(&linea) else {
                canal.enviar(&json!({"jsonrpc":"2.0","id":null,"error":{"code":-32700,"message":"JSON inválido"}}));
                continue;
            };
            let id = mensaje.get("id").cloned();
            match (mensaje.get("method").and_then(Value::as_str), id) {
                (Some("argos/detener"), None) => break,
                (Some(_), None) => {}
                (Some(metodo), Some(id)) => {
                    let params = mensaje.get("params").cloned().unwrap_or(Value::Null);
                    if metodo == "argos/iniciar" {
                        responder_inicio(&canal, id, params);
                        continue;
                    }
                    let Some(manejador) = metodos.get(metodo).cloned() else {
                        canal.enviar(&error_rpc(
                            id,
                            -32601,
                            Error::new(
                                "metodo_desconocido",
                                format!("Método desconocido: {metodo}"),
                            ),
                        ));
                        continue;
                    };
                    let canal = canal.clone();
                    hilos.retain(|h| !h.is_finished());
                    hilos.push(thread::spawn(move || {
                        canal.enviar(&atender(&canal, manejador.as_ref(), id, params));
                    }));
                }
                (None, Some(id)) => {
                    let clave = match &id {
                        Value::String(s) => s.clone(),
                        otro => otro.to_string(),
                    };
                    let resultado = match mensaje.get("error") {
                        Some(e) => Err(error_recibido(e)),
                        None => Ok(mensaje.get("result").cloned().unwrap_or(Value::Null)),
                    };
                    if let Some(tx) = canal
                        .pendientes
                        .lock()
                        .unwrap_or_else(|p| p.into_inner())
                        .remove(&clave)
                    {
                        let _ = tx.send(resultado);
                    }
                }
                (None, None) => {}
            }
        }
        // Core cerró el canal: las peticiones de servicio pendientes no tendrán respuesta.
        for (_, tx) in canal
            .pendientes
            .lock()
            .unwrap_or_else(|p| p.into_inner())
            .drain()
        {
            let _ = tx.send(Err(Error::new("core_cerrado", "Core cerró el canal")));
        }
        for hilo in hilos {
            let _ = hilo.join();
        }
        Ok(())
    }
}

fn responder_inicio(canal: &Canal, id: Value, params: Value) {
    match serde_json::from_value::<Inicio>(params) {
        Ok(inicio) if inicio.protocolo == PROTOCOLO => {
            let _ = canal.inicio.set(inicio);
            canal.enviar(&json!({"jsonrpc":"2.0","id":id,"result":{"protocolo":PROTOCOLO}}));
        }
        Ok(inicio) => canal.enviar(&error_rpc(
            id,
            -32000,
            Error::new(
                "protocolo",
                format!(
                    "Protocolo {} no compatible; se espera {PROTOCOLO}",
                    inicio.protocolo
                ),
            ),
        )),
        Err(e) => canal.enviar(&error_rpc(id, -32602, Error::parametros(e))),
    }
}

fn atender(canal: &Arc<Canal>, manejador: &Manejador, id: Value, params: Value) -> Value {
    if canal.inicio.get().is_none() {
        return error_rpc(
            id,
            -32000,
            Error::new("no_iniciado", "Core no envió argos/iniciar"),
        );
    }
    let invocacion: Invocacion = match serde_json::from_value(params) {
        Ok(i) => i,
        Err(e) => return error_rpc(id, -32602, Error::parametros(e)),
    };
    let ctx = Contexto {
        ws: invocacion.contexto.ws,
        permisos: invocacion.contexto.permisos,
        canal: canal.clone(),
    };
    match manejador(&ctx, invocacion.params) {
        Ok(resultado) => json!({"jsonrpc":"2.0","id":id,"result":resultado}),
        Err(e) => error_rpc(id, -32000, e),
    }
}

fn error_rpc(id: Value, code: i64, e: Error) -> Value {
    json!({"jsonrpc":"2.0","id":id,"error":{"code":code,"message":e.mensaje,"data":{"codigo":e.codigo}}})
}

fn error_recibido(e: &Value) -> Error {
    Error::new(
        e.pointer("/data/codigo")
            .and_then(Value::as_str)
            .unwrap_or("core"),
        e.get("message")
            .and_then(Value::as_str)
            .unwrap_or("Error de Core"),
    )
}

#[cfg(test)]
mod tests {
    use super::*;
    use std::io::BufReader;

    #[derive(Clone, Default)]
    struct Buzon(Arc<Mutex<Vec<u8>>>);
    impl Write for Buzon {
        fn write(&mut self, b: &[u8]) -> io::Result<usize> {
            self.0.lock().unwrap().extend_from_slice(b);
            Ok(b.len())
        }
        fn flush(&mut self) -> io::Result<()> {
            Ok(())
        }
    }
    impl Buzon {
        fn mensajes(&self) -> Vec<Value> {
            String::from_utf8(self.0.lock().unwrap().clone())
                .unwrap()
                .lines()
                .map(|l| serde_json::from_str(l).unwrap())
                .collect()
        }
    }

    #[derive(Deserialize)]
    struct Saludo {
        nombre: String,
    }

    fn modulo() -> Modulo {
        Modulo::new()
            .metodo("saludar", |ctx: &Contexto, p: Saludo| {
                ctx.emitir("saludo", json!({"a": p.nombre}));
                Ok(json!({"texto": format!("Hola, {}", p.nombre), "ws": ctx.workspace().map(|w| w.nombre.clone())}))
            })
            .metodo("escribir", |ctx: &Contexto, _: Value| {
                ctx.exigir("workspace.write")?;
                Ok(true)
            })
            .metodo("secreto", |ctx: &Contexto, _: Value| ctx.secreto("token"))
            .metodo("diferido", |ctx: &Contexto, _: Value| {
                let emisor = ctx.emisor();
                thread::spawn(move || emisor.emitir("tarde", json!({"ok": true})))
                    .join()
                    .unwrap();
                Ok(true)
            })
    }

    const INICIO: &str = r#"{"jsonrpc":"2.0","id":1,"method":"argos/iniciar","params":{"protocolo":1,"core":"0.2.0","modulo":{"id":"argos.hola","version":"1.0.0"},"datos":"/tmp/datos"}}"#;

    fn invocar(id: u64, metodo: &str, permisos: &str, params: &str) -> String {
        format!(
            r#"{{"jsonrpc":"2.0","id":{id},"method":"{metodo}","params":{{"contexto":{{"ws":{{"id":"w","nombre":"demo","ruta":"/tmp"}},"permisos":{permisos}}},"params":{params}}}}}"#
        )
    }

    #[test]
    fn inicia_responde_emite_y_rechaza_permisos() {
        let entrada = [
            INICIO.to_string(),
            invocar(2, "saludar", "[]", r#"{"nombre":"Ana"}"#),
            invocar(3, "escribir", r#"["workspace.read"]"#, "null"),
            invocar(4, "otro", "[]", "null"),
            invocar(5, "saludar", "[]", "{}"),
            invocar(6, "diferido", "[]", "null"),
        ]
        .join("\n");
        let salida = Buzon::default();
        modulo()
            .servir_con(BufReader::new(entrada.as_bytes()), salida.clone())
            .unwrap();
        let mensajes = salida.mensajes();
        let por_id = |id: u64| mensajes.iter().find(|m| m["id"] == id).cloned().unwrap();
        assert_eq!(por_id(1)["result"]["protocolo"], 1);
        assert_eq!(por_id(2)["result"]["texto"], "Hola, Ana");
        assert_eq!(por_id(2)["result"]["ws"], "demo");
        assert_eq!(por_id(3)["error"]["data"]["codigo"], "permiso_denegado");
        assert_eq!(por_id(4)["error"]["code"], -32601);
        assert_eq!(por_id(5)["error"]["data"]["codigo"], "parametros");
        assert!(
            mensajes
                .iter()
                .any(|m| m["method"] == "argos/evento" && m["params"]["datos"]["a"] == "Ana")
        );
        assert!(
            mensajes
                .iter()
                .any(|m| m["method"] == "argos/evento" && m["params"]["evento"] == "tarde")
        );
    }

    #[test]
    fn sin_iniciar_no_atiende() {
        let entrada = invocar(2, "saludar", "[]", r#"{"nombre":"Ana"}"#);
        let salida = Buzon::default();
        modulo()
            .servir_con(BufReader::new(entrada.as_bytes()), salida.clone())
            .unwrap();
        assert_eq!(
            salida.mensajes()[0]["error"]["data"]["codigo"],
            "no_iniciado"
        );
    }

    #[test]
    fn pide_un_secreto_a_core_y_espera_la_respuesta() {
        let (lector, mut escritor) = io::pipe().unwrap();
        let salida = Buzon::default();
        let copia = salida.clone();
        let servidor =
            thread::spawn(move || modulo().servir_con(BufReader::new(lector), copia).unwrap());
        writeln!(escritor, "{INICIO}").unwrap();
        writeln!(
            escritor,
            "{}",
            invocar(2, "secreto", r#"["secrets"]"#, "null")
        )
        .unwrap();
        // Espera a que el sidecar pida el secreto y le responde como lo haría Core.
        let peticion = loop {
            if let Some(m) = salida
                .mensajes()
                .into_iter()
                .find(|m| m["method"] == "argos/secreto.leer")
            {
                break m;
            }
            thread::sleep(Duration::from_millis(5));
        };
        assert_eq!(peticion["params"]["clave"], "token");
        writeln!(
            escritor,
            r#"{{"jsonrpc":"2.0","id":{},"result":{{"valor":"abc"}}}}"#,
            peticion["id"]
        )
        .unwrap();
        let respuesta = loop {
            if let Some(m) = salida.mensajes().into_iter().find(|m| m["id"] == 2) {
                break m;
            }
            thread::sleep(Duration::from_millis(5));
        };
        assert_eq!(respuesta["result"], "abc");
        drop(escritor);
        servidor.join().unwrap();
    }

    #[test]
    fn detener_termina_el_bucle() {
        let entrada = format!(
            "{INICIO}\n{{\"jsonrpc\":\"2.0\",\"method\":\"argos/detener\"}}\n{}",
            invocar(2, "saludar", "[]", r#"{"nombre":"Ana"}"#)
        );
        let salida = Buzon::default();
        modulo()
            .servir_con(BufReader::new(entrada.as_bytes()), salida.clone())
            .unwrap();
        assert!(salida.mensajes().iter().all(|m| m["id"] != 2));
    }
}
