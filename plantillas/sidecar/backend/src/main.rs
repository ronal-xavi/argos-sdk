//! Backend de __TITULO__. Core lo lanza al abrir el módulo y le habla por stdin y stdout.
use argos_sidecar::{Contexto, Error, Modulo};
use serde::Deserialize;
use serde_json::{Value, json};

#[derive(Deserialize)]
struct Saludar {
    nombre: String,
}

fn saludar(ctx: &Contexto, p: Saludar) -> Result<Value, Error> {
    let lugar = ctx
        .workspace()
        .map(|w| w.nombre.clone())
        .unwrap_or_else(|| "sin workspace".into());
    let texto = format!("Hola, {} ({lugar})", p.nombre);
    // Llega a la interfaz por argos.escuchar('saludo', …).
    ctx.emitir("saludo", json!({ "texto": texto }));
    Ok(json!({ "texto": texto }))
}

fn main() -> std::io::Result<()> {
    Modulo::new().metodo("saludar", saludar).servir()
}
