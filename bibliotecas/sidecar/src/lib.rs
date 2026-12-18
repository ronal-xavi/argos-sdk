//! Lado del sidecar del protocolo 1 entre Argos Core y un módulo.
//!
//! ```no_run
//! use argos_sidecar::{Contexto, Error, Modulo};
//! use serde_json::{Value, json};
//!
//! fn saludar(ctx: &Contexto, _: Value) -> Result<Value, Error> {
//!     let ws = ctx.exigir_workspace()?;
//!     ctx.emitir("saludo", json!({ "ws": ws.nombre }));
//!     Ok(json!({ "texto": format!("Hola desde {}", ws.nombre) }))
//! }
//!
//! fn main() -> std::io::Result<()> {
//!     Modulo::new().metodo("saludar", saludar).servir()
//! }
//! ```
//!
//! Además incluye las utilidades que Core usa con los workspaces:
//! [`rutas`] (resolver rutas sin salir del workspace) y [`git`] (ejecutar Git acotado).

mod error;
pub mod git;
pub mod protegidos;
pub mod rutas;
mod servidor;
mod utf8;

pub use error::{ArgosError, Error, Resultado};
pub use servidor::{Contexto, Emisor, Inicio, Modulo, ModuloInfo, PROTOCOLO, Workspace};
pub use utf8::Utf8Partido;
