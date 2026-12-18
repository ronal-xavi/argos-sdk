# __TITULO__

Módulo de Argos Core (`__ID__`) con interfaz Angular y backend sidecar en Rust.

## Estructura

| Ruta | Contenido |
| --- | --- |
| `argos.json` | Manifiesto: identidad, interfaz, backend, contribuciones y permisos |
| `ui/` | Interfaz Angular compilada como elemento `<__ELEMENTO__>` |
| `backend/` | Sidecar en Rust que Core lanza al abrir el módulo |
| `recursos/` | Icono del módulo |

## Compilar y empaquetar

```sh
npm install
npm run preparar
npm run build
npm run empaquetar
```

`npm run empaquetar` genera `dist/__ID__-<versión>-aarch64-apple-darwin.argos` firmado con la clave de `~/.config/argos-sdk/editor.pem`. Instálalo en Core con **Extensiones → Instalar desde archivo**.

`npm run entorno` sirve la interfaz en http://localhost:4400 con los estilos de Core y el sidecar real.

## Publicar

1. Sube la versión en `argos.json` y anota el cambio en `CHANGELOG.md`.
2. Crea el tag `v<versión>` y súbelo. El workflow `Publicar` adjunta el `.argos` al release.
3. Regenera el catálogo en `argos-catalogo`.
