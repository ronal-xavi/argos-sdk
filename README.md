# SDK de Argos · API 2

Herramientas, contratos y plantillas para crear módulos de [Argos Core](https://github.com/ronal-xavi/argos-core). Un módulo se compila por separado, se empaqueta en un `.argos` firmado y Core lo instala desde el [catálogo](https://github.com/ronal-xavi/argos-catalogo) o desde un archivo.

| Carpeta | Contenido |
| --- | --- |
| [esquemas](esquemas) | Manifiesto `argos.json`, `contenido.json` del paquete, catálogo y protocolo del sidecar |
| [cli](cli) | Comando `argos`: `nuevo`, `validar`, `empaquetar`, `firmar`, `verificar`, `clave` y `entorno` |
| [bibliotecas/ui](bibliotecas/ui) | `@argos/ui`: tipos del objeto `argos` y `registrarModulo()` |
| [bibliotecas/sidecar](bibliotecas/sidecar) | Crate `argos-sidecar`: protocolo del sidecar y utilidades de rutas y Git |
| [bibliotecas/ui-componentes](bibliotecas/ui-componentes) | Componentes compartidos entre módulos (se completa en la fase 4) |
| [plantillas](plantillas) | Módulos de partida: `ui`, `wasm` y `sidecar` |
| [ejemplos](ejemplos) | Lector, Cálculo y Resultados |
| [entorno](entorno) | Servidor local para probar la interfaz con los estilos de Core |
| [doc](doc) | [Paquete y manifiesto](doc/paquete.md), [interfaz](doc/interfaz.md), [sidecar](doc/sidecar.md) y [Wasm](doc/wasm.md) |

## Crear un módulo

El repositorio [argos-modulo-plantilla](https://github.com/ronal-xavi/argos-modulo-plantilla) es una plantilla de GitHub con la estructura de un módulo sidecar. También puedes generarlo con el CLI:

```sh
npx --package=https://github.com/ronal-xavi/argos-sdk/releases/download/v2.0.0/argos-sdk-2.0.0.tgz \
  argos nuevo sidecar argos.mi-modulo
```

Todos los módulos tienen la misma estructura:

```
argos-modulo-<nombre>/
├── argos.json      manifiesto
├── README.md
├── CHANGELOG.md
├── ui/             interfaz Angular compilada como elemento personalizado
├── backend/        sidecar en Rust o biblioteca Wasm (opcional)
├── recursos/       icono.svg
├── doc/            documentación adicional (opcional)
└── .github/workflows/publicar.yml
```

## Depender del SDK

Los módulos fijan la versión del SDK por tag. No se publica en npm ni en crates.io.

```jsonc
// package.json
"devDependencies": { "@argos/sdk": "https://github.com/ronal-xavi/argos-sdk/releases/download/v2.0.0/argos-sdk-2.0.0.tgz" }
// ui/package.json
"dependencies": { "@argos/ui": "https://github.com/ronal-xavi/argos-sdk/releases/download/v2.0.0/argos-ui-2.0.0.tgz" }
```

```toml
# backend/Cargo.toml
argos-sidecar = { git = "https://github.com/ronal-xavi/argos-sdk", tag = "v2.0.0" }
```

## Firma

Todos los paquetes y el catálogo se firman con una clave Ed25519 del editor. La clave privada vive en `~/.config/argos-sdk/editor.pem` y nunca entra en un repositorio. Core lleva la clave pública embebida en su binario: `argos clave publica` la muestra en el mismo formato.

Para publicar desde GitHub Actions, guarda la clave como secreto del repositorio del módulo:

```sh
gh secret set ARGOS_EDITOR_PEM --repo ronal-xavi/argos-modulo-<nombre> < ~/.config/argos-sdk/editor.pem
```

Si pierdes la clave tendrás que publicar una versión de Core con otra clave y volver a firmar todos los módulos. Guarda una copia de seguridad cifrada.

## Desarrollar el SDK

```sh
npm install
npm test                                     # esquemas, paquetes, catálogo y plantillas
cargo test --manifest-path bibliotecas/sidecar/Cargo.toml
npm run build --prefix bibliotecas/ui
npm run empaquetar                           # dist/argos-sdk-<v>.tgz y dist/argos-ui-<v>.tgz
```

Para publicar una versión: sube la versión en `package.json` y `bibliotecas/ui/package.json`, crea el tag `v<versión>`, ejecuta `npm run empaquetar` y adjunta los dos `.tgz` al release.

La API 1 (paquetes JSON con vistas declarativas) está en el tag [v1.0.0](https://github.com/ronal-xavi/argos-sdk/tree/v1.0.0). Core la mantiene solo para los módulos todavía integrados.
