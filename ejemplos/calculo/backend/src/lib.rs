//! Backend Wasm de Cálculo (ABI de la API 2). Ver plantillas/wasm para la descripción del ABI.
use serde::Deserialize;
use serde_json::{Value, json};

#[derive(Deserialize)]
struct Peticion {
    metodo: String,
    #[serde(default)]
    params: Value,
}

#[derive(Deserialize)]
struct Factores {
    a: i32,
    b: i32,
}

fn atender(p: Peticion) -> Result<Value, (&'static str, String)> {
    match p.metodo.as_str() {
        "multiplicar" => {
            let f: Factores =
                serde_json::from_value(p.params).map_err(|e| ("parametros", e.to_string()))?;
            let producto = f
                .a
                .checked_mul(f.b)
                .ok_or(("desborde", "El producto no cabe en 32 bits".to_string()))?;
            Ok(json!(producto))
        }
        otro => Err(("metodo_desconocido", format!("Método desconocido: {otro}"))),
    }
}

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
