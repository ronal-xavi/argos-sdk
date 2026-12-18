# Extensiones de Argos Core · API 1.0.0

El Core interpreta el manifiesto y crea las vistas con la paleta, la tipografía y la densidad del usuario. La API admite vistas de lectura, texto, cálculo y resultados. Para agregar un módulo con estas capacidades basta con instalar un paquete firmado.

## Crear y probar una extensión

Desde la raíz de la distribución, tras ejecutar `npm ci --prefix sdk`, copia [el ejemplo](ejemplo/argos.json) a una carpeta nueva. Cambia `id`, `publisher`, `title`, `description` y `views`. Deja el manifiesto en la raíz bajo el nombre `argos.json`. La herramienta genera un archivo nuevo y rechaza sobrescribir uno existente.

```sh
node sdk/argos.mjs verificar sdk/ejemplo/notas.argos
node sdk/argos.mjs empaquetar sdk/ejemplo /tmp/notas.argos
node sdk/argos.mjs verificar /tmp/notas.argos
node --test sdk/conformidad.test.mjs
```

En **Extensiones → Instalar desde archivo**, revisa el editor y los permisos. Para probar una actualización usa [la versión 1.1](ejemplo/notas-1.1.argos) después de [la 1.0](ejemplo/notas.argos). El Core incorpora el comando `demo.notas.abrir` mientras la extensión está activa. Para publicar una actualización conserva la identidad y aumenta la versión. Al actualizar o retornar a la versión anterior, vuelve a activar el paquete en los otros workspaces donde lo necesites.

## Contrato

El [esquema del manifiesto](manifest.schema.json) y el [validador](validar.mjs) describen los campos aceptados. Usa identificadores en minúsculas de la forma `editor.nombre` y un rango de API compatible con `^1.0.0`. Los campos desconocidos, las claves de ajustes repetidas y los permisos ausentes o sobrantes invalidan el paquete. El validador final está en [Rust](../proyecto/src-tauri/src/application/extensiones.rs).

| Vista | Campos propios | Permisos precisos | Referencia |
| --- | --- | --- | --- |
| `text` | `text` como texto plano | Ninguno | [Notas](ejemplo/argos.json) |
| `tree` | Árbol y previsualización integrados | `workspace.list`, `documents.open` | [Lector](../proyecto/catalogo/compatibilidad/lector/argos.json) |
| `wasm` | `entry` en la raíz y `publish` opcional en la vista | `wasm.run`, además de `events.publish` si publica | [Cálculo](../proyecto/catalogo/compatibilidad/calculo/argos.json) |
| `events` | `source` identifica al emisor | `events.subscribe` | [Resultados](../proyecto/catalogo/compatibilidad/resultados/argos.json) |
| `native` | `bridge` reservado al catálogo de esta compilación | `native.compat` | [Archivos](../modulos/archivos/argos.json) |

Cada vista lleva `kind` y `label`. Se admiten de 1 a 32 vistas y hasta 32 ajustes booleanos con `id`, `label` y `default`. Los ajustes se guardan por workspace. El árbol interpreta `ocultos` y el cálculo interpreta `hex`. Los textos se muestran como datos. Las extensiones externas carecen de acceso directo a la shell, a Tauri y a la red.

El Core valida el workspace registrado, la revisión del registro, la identidad y el permiso antes y después de cada operación del SDK. Lector usa las reglas de rutas y archivos protegidos del workspace. Las respuestas obsoletas se descartan. En cada ventana se guardan en memoria hasta 50 resultados numéricos de la sesión. Para recibirlos, activa Cálculo y Resultados antes de ejecutar la operación. Cambiar de workspace, de revisión o de modo seguro invalida los resultados anteriores.

## ABI de cálculo

El único punto de entrada es `main.wasm`, con un máximo de 65 536 bytes. Debe exportar `run(i32, i32) -> i32`. Se permiten secciones personalizadas, tipos, funciones, exportaciones y código. Se excluyen memoria lineal, tablas, arranque automático e importaciones. El instalador hace una ejecución de prueba con dos unos.

El [supervisor Rust](../proyecto/src-tauri/src/adapters/ejecutor.rs) ejecuta el [auxiliar fijo](../proyecto/host/ejecutar.cjs) en un proceso por solicitud. Se busca Node en `/opt/homebrew/bin/node`, `/usr/local/bin/node` y `/usr/bin/node`. Se limpia el entorno y se limita la generación antigua del heap de V8 a 32 MiB. La memoria total del proceso puede superar ese valor. El supervisor corta una ejecución bloqueada tras dos segundos. Se descarta la salida de error del proceso.

El [protocolo 1](protocolo.schema.json) usa un objeto JSON por entrada estándar con `protocol`, `id`, `a`, `b` y `wasm` en base64. La respuesta lleva `protocol`, `id` y `value`. Rust comprueba la correlación y traduce fallos a `codigo` y `mensaje` para la interfaz.

## Firma y distribución

Un archivo `.argos` externo es un objeto JSON con `payload` y `signature` en base64. Los bytes de `payload` contienen el JSON UTF-8 con `manifest` y, cuando corresponde, `wasm` en base64. La firma Ed25519 cubre esos bytes exactos. El Core limita el campo `payload` a 160 000 caracteres.

Esta edición usa una sola clave pública local en `proyecto/catalogo/editor.pub`. El campo `publisher` declara un espacio de nombres y todos los paquetes deben estar firmados por ese editor de confianza. La clave privada de firma reside fuera del proyecto en `~/.config/argos-sdk/editor.pem`. Solo la máquina que la conserva puede firmar para este catálogo. Los paquetes de ejemplo ya firmados se pueden verificar e instalar sin ella.

Cuando cambia el catálogo oficial, el mantenedor ejecuta `node sdk/argos.mjs catalogo` y recompila la aplicación. Las entradas Angular oficiales añaden un campo `vista`. La huella SHA-256 de todo el contenedor se fija en la compilación. El Core coteja esa huella además de verificar el manifiesto. La herramienta de empaquetado externo rechaza el uso de `bridge`.
