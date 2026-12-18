# Sidecar

El sidecar es un binario nativo para `aarch64-apple-darwin`. Core lo lanza la primera vez que la interfaz llama a `argos.invocar` y lo detiene al desactivar el módulo en todos los workspaces o al cerrarse.

## Entorno

- `cwd` es la carpeta de datos del módulo: `~/.argos-core/datos/<id>`.
- El entorno solo contiene `HOME`, `LANG`, `TMPDIR` y un `PATH` con `/usr/bin`, `/bin`, `/usr/sbin`, `/opt/homebrew/bin` y `/usr/local/bin`.
- stdin y stdout son el canal del protocolo. stderr va a `~/.argos-core/registros/<id>.log`.

## Protocolo 1

JSON-RPC 2.0, un mensaje por línea. El [esquema](../esquemas/protocolo-sidecar.schema.json) describe cada mensaje.

| Dirección | Mensaje | Descripción |
| --- | --- | --- |
| Core → sidecar | `argos/iniciar` | Primera petición: protocolo, versión de Core, módulo y carpeta de datos |
| Core → sidecar | `<método>` | Invocación con `{ contexto: { ws, permisos }, params }` |
| Core → sidecar | `argos/detener` | Notificación de cierre. Después de 2 s Core termina el proceso |
| sidecar → Core | `argos/evento` | Notificación `{ evento, datos }` para la interfaz propia |
| sidecar → Core | `argos/secreto.leer`, `.guardar`, `.borrar` | Secretos propios en el llavero. Requieren `secrets` |

Los errores usan `error.data.codigo`, que llega a la interfaz como `codigo`.

Core comprueba que el módulo esté activo en el workspace. El sidecar comprueba los permisos de cada petición con `ctx.exigir("workspace.write")`, porque solo él sabe qué hace cada método.

## `argos-sidecar`

```rust
use argos_sidecar::{rutas, Contexto, Error, Modulo};
use serde_json::{json, Value};

fn leer(ctx: &Contexto, p: Value) -> Result<Value, Error> {
    ctx.exigir("workspace.read")?;
    let ws = ctx.exigir_workspace()?;
    let raiz = rutas::canonicalizar_raiz(&ws.ruta)?;
    let ruta = rutas::resolver_existente(&raiz, p["ruta"].as_str().unwrap_or(""))?;
    rutas::exigir_legible(&ruta)?;
    Ok(json!(std::fs::read_to_string(ruta)?))
}

fn main() -> std::io::Result<()> {
    Modulo::new().metodo("leer", leer).servir()
}
```

- `rutas` rechaza rutas absolutas, `..` y enlaces que salen del workspace, y protege llaves y credenciales.
- `git::Git` ejecuta Git con argumentos separados, sin pedir credenciales por terminal, con tiempo máximo y salida acotada.
- Cada petición se atiende en su propio hilo. Para operaciones largas, responde rápido y emite eventos.
