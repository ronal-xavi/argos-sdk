# __TITULO__

Módulo de Argos Core (`__ID__`) con backend Wasm y una vista declarativa que dibuja Core.

## Estructura

| Ruta | Contenido |
| --- | --- |
| `argos.json` | Manifiesto: identidad, backend, vistas y permisos |
| `backend/` | Biblioteca Rust compilada a `wasm32-unknown-unknown` |
| `recursos/` | Icono del módulo |

La vista `form` de `argos.json` muestra un formulario. Al enviarlo, Core llama al método `sumar` del backend con los campos como parámetros y muestra el resultado.

## Compilar y empaquetar

```sh
rustup target add wasm32-unknown-unknown
npm install
npm run build
npm run empaquetar
```

Un backend Wasm no tiene acceso a archivos, procesos ni red. Core limita cada llamada a 16 MB de memoria y 2 segundos.

## Publicar

1. Sube la versión en `argos.json` y anota el cambio en `CHANGELOG.md`.
2. Crea el tag `v<versión>` y súbelo. El workflow `Publicar` adjunta el `.argos` al release.
3. Regenera el catálogo en `argos-catalogo`.
