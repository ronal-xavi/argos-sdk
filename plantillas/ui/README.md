# __TITULO__

Módulo de Argos Core (`__ID__`) con interfaz Angular y sin backend.

## Estructura

| Ruta | Contenido |
| --- | --- |
| `argos.json` | Manifiesto: identidad, interfaz, contribuciones y permisos |
| `ui/` | Interfaz Angular compilada como elemento `<__ELEMENTO__>` |
| `recursos/` | Icono del módulo |

## Compilar y empaquetar

```sh
npm install
npm run preparar
npm run build
npm run empaquetar
```

`npm run empaquetar` genera `dist/__ID__-<versión>-any.argos` firmado con la clave de `~/.config/argos-sdk/editor.pem`. Instálalo en Core con **Extensiones → Instalar desde archivo**.

Si el módulo necesita leer archivos, usar Git o la red, empieza desde la plantilla `sidecar`.

## Publicar

1. Sube la versión en `argos.json` y anota el cambio en `CHANGELOG.md`.
2. Crea el tag `v<versión>` y súbelo. El workflow `Publicar` adjunta el `.argos` al release.
3. Regenera el catálogo en `argos-catalogo`.
