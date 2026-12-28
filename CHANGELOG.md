# Cambios

## 2.2.0

- La API 2.1 incorpora las opciones de terminal `titulo` y `alEstado` y los controles `mostrar()` y `cerrar()` por sesión. Requiere Core 0.3.3 para estas funciones.

## 2.1.0

- `argos-sidecar`: `Contexto::emisor()` devuelve un `Emisor` clonable para emitir eventos después de responder (vigilantes de archivos, tareas largas).
- El validador rechaza rangos `api` y `core` con `||` o `a - b`, que Core no admite.
- CI compatible con Node 24.

## 2.0.0

- API 2 de módulos: interfaz como elemento personalizado, backend sidecar o Wasm, contribuciones declaradas y permisos nuevos.
- Paquete `.argos` en formato ZIP con `contenido.json` firmado. Admite interfaces Angular y binarios.
- Catálogo firmado con `seq` y caducidad, que Core descarga desde `argos-catalogo`.
- Protocolo 1 del sidecar: JSON-RPC 2.0 por stdio.
- CLI `argos` con `nuevo`, `validar`, `empaquetar`, `firmar`, `verificar`, `clave` y `entorno`.
- Bibliotecas `@argos/ui` y `argos-sidecar`, plantillas `ui`, `wasm` y `sidecar`, y workflow reutilizable de publicación.
- Los ejemplos Lector, Cálculo y Resultados pasan a la API 2.

## 1.0.0

- API 1: manifiesto con vistas declarativas y paquete JSON firmado. Se mantiene en Core solo por compatibilidad.
