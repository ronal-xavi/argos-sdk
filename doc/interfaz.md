# Interfaz de un módulo

La interfaz es un proyecto Angular en `ui/` que se compila como elemento personalizado. Core importa `ui/main.js` desde su protocolo local `argos-modulo://`, crea el elemento, le asigna la propiedad `argos` y lo inserta en el panel principal.

```ts
// ui/src/main.ts
import { registrarModulo } from '@argos/ui';
import { Modulo } from './app/modulo';
void registrarModulo('argos.hola', Modulo);
```

```ts
// ui/src/app/modulo.ts
import { inject } from '@angular/core';
import { ARGOS } from '@argos/ui';

export class Modulo {
  private argos = inject(ARGOS);
  async cargar() {
    const datos = await this.argos.invocar('estado');
  }
}
```

`registrarModulo` crea una aplicación Angular sin zone.js. Cada módulo lleva su propia copia de Angular. No uses Shadow DOM: la interfaz hereda las variables CSS, las fuentes y las clases de Core (`btn`, `primary`, `--fg`, `--line`, `--accent`, `--space-*`). Cuando el usuario cambia de tema, cambian las variables y la interfaz se actualiza sola.

## Objeto `argos`

Los tipos completos están en [`@argos/ui`](../bibliotecas/ui/src/index.ts).

| Miembro | Uso |
| --- | --- |
| `workspace.actual()` y `alCambiar()` | Workspace activo. La ruta solo llega con `workspace.read` |
| `invocar(metodo, params)` | Llama al backend propio. Rechaza con `{ codigo, mensaje }` |
| `escuchar(evento, fn)` | Eventos que emite el backend propio |
| `eventos.publicar()` y `suscribir()` | Eventos entre módulos |
| `comandos.manejar(id, fn)` | Ejecuta un comando declarado en `contributes.commands` |
| `ajustes.leer(id)` y `alCambiar()` | Valor del ajuste en el workspace activo |
| `permisos.tiene(p)` | Permisos efectivos en el workspace activo |
| `avisos.info()`, `error()` y `confirmar()` | Avisos de Core |
| `terminal.abrir()` | Abre la terminal de Core. Requiere `terminal` |
| `barra.titulo()` y `estado()` | Texto en la barra de título y en la de estado |
| `ventana.estadoInicial()` y `alDesacoplar()` | Estado al abrir el módulo en otra ventana |

## Límite de seguridad

La interfaz corre en la misma página que Core. Los permisos protegen contra errores, pero un módulo malicioso podría llamar directamente a operaciones internas de Core. Por eso Core solo instala paquetes firmados por la clave del editor.

## Probar sin Core

`npm run entorno` (o `argos entorno .`) sirve la interfaz compilada en http://localhost:4400 con los estilos de Core y un objeto `argos` que habla con el sidecar real. Los secretos se guardan en memoria.
