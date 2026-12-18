# Ejemplos

Módulos pequeños que usan las vistas declarativas que dibuja Core. No necesitan Angular.

| Ejemplo | Muestra |
| --- | --- |
| [lector](lector) | Vista `tree` con el permiso `workspace.read` y un ajuste booleano |
| [calculo](calculo) | Backend Wasm, vista `form` y publicación del evento `resultado` |
| [resultados](resultados) | Vista `events` que recibe los resultados de Cálculo |

Lector y Resultados no tienen código: basta con empaquetarlos.

```sh
node ../cli/argos.mjs empaquetar lector
node ../cli/argos.mjs empaquetar resultados
```
