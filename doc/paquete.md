# Manifiesto y paquete

## Manifiesto `argos.json`

El [esquema](../esquemas/manifiesto.schema.json) describe todos los campos. El [validador](../cli/lib/manifiesto.mjs) añade las reglas que un esquema no expresa.

| Campo | Regla |
| --- | --- |
| `id` | `<publisher>.<nombre>` en minúsculas. No cambia nunca: identifica instalaciones, datos y secretos |
| `version` | `X.Y.Z`. Una actualización debe tener una versión mayor |
| `api` | Rango de la API 2, por ejemplo `^2.0.0` |
| `core` | Rango de versiones de Core compatibles, por ejemplo `>=0.2.0 <1.0.0` |
| `icon` | SVG en `recursos/`, de 8 KB como máximo |
| `ui` | `element` es el id con `.` cambiado por `-`. `entry` es el JS principal dentro de `ui/` |
| `backend` | `{ "kind": "sidecar", "entry": "backend/<binario>" }` o `{ "kind": "wasm", "entry": "backend/main.wasm" }` |
| `contributes.sidebar` | Entradas de la barra lateral. Hace falta al menos una para `onOpen` |
| `contributes.commands` | Comandos de la paleta. El id empieza por el id del módulo. `key` es un atajo opcional, como `Cmd+Shift+H` |
| `contributes.settings` | Ajustes por workspace de tipo `boolean`, `string` o `enum` |
| `contributes.views` | Vistas declarativas que dibuja Core: `text`, `tree`, `events` y `form`. Excluyentes con `ui` |
| `activation` | `onOpen`, `onCommand` y `onStartup` |
| `permissions` | Ver la tabla siguiente |

### Permisos

| Permiso | Qué permite |
| --- | --- |
| `workspace.read` | Conocer la ruta del workspace y leerlo |
| `workspace.write` | Escribir en el workspace. El usuario lo concede por workspace en Configuración |
| `process.spawn` | Lanzar procesos desde el sidecar (git, ssh, aws) |
| `network` | Conexiones de red desde el sidecar |
| `terminal` | Abrir la terminal de Core |
| `secrets` | Guardar y leer secretos propios en el llavero de macOS |
| `events.publish` | Publicar eventos para otros módulos |
| `events.subscribe` | Recibir eventos de otros módulos |

Un backend Wasm no puede pedir `process.spawn`, `network`, `terminal` ni `secrets`. Un módulo sin backend no puede pedir `process.spawn`, `network` ni `secrets`.

## Paquete `.argos` (formato 2)

Un paquete es un ZIP:

```
argos.json
contenido.json    lista de archivos con su SHA-256 y tamaño, id, versión y arquitectura
firma.sig         firma Ed25519, en base64, de los bytes exactos de contenido.json
ui/…
backend/…
recursos/…
```

Core rechaza el paquete si:

- la firma no corresponde a la clave del editor,
- falta un archivo de `contenido.json` o sobra alguno,
- un archivo no coincide con su huella o tamaño,
- hay rutas absolutas, con `..` o enlaces simbólicos,
- supera 2 000 archivos o 300 MB descomprimido,
- `argos.json` no es válido o no coincide con `contenido.json`.

El nombre del archivo es `<id>-<versión>-<arch>.argos`. `arch` es `aarch64-apple-darwin` si hay sidecar y `any` en otro caso.

## Catálogo

`argos-catalogo` publica `catalogo.json` y `catalogo.json.sig`, la firma de sus bytes exactos. Cada versión lleva la URL del paquete, su SHA-256 y tamaño, su arquitectura, los rangos `api` y `core` y los permisos. Core rechaza un catálogo con un `seq` menor que el último aceptado y no instala desde un catálogo caducado. El [esquema](../esquemas/catalogo.schema.json) describe el formato.
