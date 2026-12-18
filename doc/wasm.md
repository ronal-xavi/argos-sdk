# Backend Wasm

Para módulos simples que no necesitan archivos, procesos ni red. Core ejecuta el módulo con un intérprete embebido (wasmi), sin Node.

## ABI de la API 2

El módulo exporta:

| Exportación | Firma | Uso |
| --- | --- | --- |
| `memory` | memoria lineal | Core lee y escribe en ella |
| `argos_reservar` | `(len: i32) -> i32` | Devuelve un bloque de `len` bytes para la petición |
| `argos_invocar` | `(ptr: i32, len: i32) -> i64` | Atiende la petición y devuelve `(puntero << 32) \| longitud` de la respuesta |

La petición es JSON `{ "metodo", "params", "contexto" }`, el mismo que recibe un sidecar. La respuesta es `{ "ok": valor }` o `{ "error": { "codigo", "mensaje" } }`.

El módulo no puede importar funciones. Cada llamada usa una instancia nueva, así que no hay estado entre llamadas.

## Límites

- 16 MB de memoria y 2 MB de binario.
- 10 millones de unidades de combustible y 2 segundos de reloj por llamada.

La plantilla [`wasm`](../plantillas/wasm) y el ejemplo [Cálculo](../ejemplos/calculo) implementan el ABI en Rust.
