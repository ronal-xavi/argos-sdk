//! Backend Wasm de __TITULO__ (ABI de la API 2).
//!
//! Core reserva memoria con `argos_reservar`, escribe la petición en JSON
//! `{ "metodo", "params", "contexto" }` y llama a `argos_invocar`. La respuesta es
//! `{ "ok": valor }` o `{ "error": { "codigo", "mensaje" } }`, devuelta como
//! `(puntero << 32) | longitud`. Cada llamada usa una instancia nueva: no guardes estado.
use serde::Deserialize;
use serde_json::{Value, json};

#[derive(Deserialize)]
struct Peticion {
    metodo: String,
    #[serde(default)]
    params: Value,
}

#[derive(Deserialize)]
struct Sumar {
    a: i64,
    b: i64,
}

fn atender(p: Peticion) -> Result<Value, (&'static str, String)> {
    match p.metodo.as_str() {
        "sumar" => {
            let s: Sumar =
                serde_json::from_value(p.params).map_err(|e| ("parametros", e.to_string()))?;
            let total = s
                .a
                .checked_add(s.b)
                .ok_or(("desborde", "El resultado no cabe en 64 bits".to_string()))?;
            Ok(json!(total))
        }
        otro => Err(("metodo_desconocido", format!("Método desconocido: {otro}"))),
    }
}

/// Reserva `len` bytes para la petición. La memoria no se libera: la instancia se descarta.
#[unsafe(no_mangle)]
pub extern "C" fn argos_reservar(len: i32) -> i32 {
    let bloque = vec![0u8; len.max(0) as usize].into_boxed_slice();
    Box::leak(bloque).as_mut_ptr() as i32
}

#[unsafe(no_mangle)]
pub extern "C" fn argos_invocar(ptr: i32, len: i32) -> i64 {
    // SAFETY: Core escribió `len` bytes en el bloque que devolvió argos_reservar.
    let entrada = unsafe { std::slice::from_raw_parts(ptr as *const u8, len.max(0) as usize) };
    let respuesta = match serde_json::from_slice::<Peticion>(entrada) {
        Ok(p) => match atender(p) {
            Ok(v) => json!({ "ok": v }),
            Err((codigo, mensaje)) => json!({ "error": { "codigo": codigo, "mensaje": mensaje } }),
        },
        Err(e) => json!({ "error": { "codigo": "peticion", "mensaje": e.to_string() } }),
    };
    let bytes = Box::leak(respuesta.to_string().into_bytes().into_boxed_slice());
    ((bytes.as_ptr() as u32 as i64) << 32) | bytes.len() as i64
}
