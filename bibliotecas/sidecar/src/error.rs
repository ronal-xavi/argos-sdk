use serde::{Deserialize, Serialize};
use std::fmt;
use std::path::PathBuf;

/// Error que viaja a Core y llega a la interfaz como `{ codigo, mensaje }`.
/// El mensaje se muestra al usuario: no incluyas secretos ni contenido de archivos.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
pub struct Error {
    pub codigo: String,
    pub mensaje: String,
}

impl Error {
    pub fn new(codigo: impl Into<String>, mensaje: impl Into<String>) -> Self {
        Self {
            codigo: codigo.into(),
            mensaje: mensaje.into(),
        }
    }

    pub fn permiso(permiso: &str) -> Self {
        Self::new(
            "permiso_denegado",
            format!("El módulo no tiene el permiso {permiso} en este workspace"),
        )
    }

    pub fn parametros(detalle: impl fmt::Display) -> Self {
        Self::new("parametros", format!("Parámetros inválidos: {detalle}"))
    }
}

impl fmt::Display for Error {
    fn fmt(&self, f: &mut fmt::Formatter<'_>) -> fmt::Result {
        f.write_str(&self.mensaje)
    }
}

impl std::error::Error for Error {}

impl From<std::io::Error> for Error {
    fn from(error: std::io::Error) -> Self {
        ArgosError::from(error).into()
    }
}

/// Errores de las utilidades de rutas y Git. Son los mismos códigos que usa Core.
#[derive(Debug, thiserror::Error)]
pub enum ArgosError {
    #[error("La ruta no es válida: {0}")]
    RutaInvalida(String),

    #[error("La ruta queda fuera del workspace")]
    FueraDelWorkspace,

    #[error("No existe: {}", .0.display())]
    NoEncontrado(PathBuf),

    #[error("«{0}» está protegido: Argos no lee su contenido")]
    Protegido(String),

    #[error("Git no está instalado o no se encuentra en el PATH")]
    GitNoInstalado,

    #[error("«{0}» no es un repositorio de Git")]
    NoEsRepo(String),

    #[error("Git tardó más de {0} segundos y se canceló")]
    GitTiempoAgotado(u64),

    /// Git terminó con error. `mensaje` es su salida de error, sin credenciales.
    #[error("Git falló: {mensaje}")]
    GitFallo { codigo: i32, mensaje: String },

    #[error("{mensaje}")]
    Dominio {
        codigo: &'static str,
        mensaje: String,
    },

    #[error("Error de disco: {0}")]
    Io(String),
}

impl ArgosError {
    pub fn codigo(&self) -> &'static str {
        match self {
            Self::RutaInvalida(_) => "ruta_invalida",
            Self::FueraDelWorkspace => "fuera_del_workspace",
            Self::NoEncontrado(_) => "no_encontrado",
            Self::Protegido(_) => "protegido",
            Self::GitNoInstalado => "git_no_instalado",
            Self::NoEsRepo(_) => "no_es_repo",
            Self::GitTiempoAgotado(_) => "git_tiempo_agotado",
            Self::GitFallo { .. } => "git_fallo",
            Self::Dominio { codigo, .. } => codigo,
            Self::Io(_) => "io",
        }
    }
}

impl From<std::io::Error> for ArgosError {
    fn from(error: std::io::Error) -> Self {
        Self::Io(error.kind().to_string())
    }
}

impl From<ArgosError> for Error {
    fn from(error: ArgosError) -> Self {
        Self::new(error.codigo(), error.to_string())
    }
}

pub type Resultado<T> = Result<T, ArgosError>;
