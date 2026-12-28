// @argos/ui: contrato entre la interfaz de un módulo y Argos Core (API 2).
import {
  EnvironmentProviders,
  InjectionToken,
  Provider,
  Type,
  provideZonelessChangeDetection,
} from '@angular/core';
import { createApplication } from '@angular/platform-browser';
import { createCustomElement } from '@angular/elements';

/** Versión de la API que describen estos tipos. */
export const API_ARGOS = '2.1.0';

export type EstadoSesionTerminal = 'abriendo' | 'lista' | 'terminada' | 'fallida' | 'cerrada';
export interface ControlTerminal {
  mostrar(): void;
  cerrar(): void;
}
export interface OpcionesTerminal {
  cwd?: string;
  comando?: string;
  titulo?: string;
  /** Solo para esta pestaña. El programa anuncia que está listo con OSC 777;argos-lista BEL. */
  alEstado?: (estado: EstadoSesionTerminal, control: ControlTerminal) => void;
}

export type Desuscribir = () => void;

export interface Workspace {
  id: string;
  nombre: string;
  /** Ruta absoluta de la carpeta del workspace. */
  ruta: string;
}

export interface ItemEstado {
  id: string;
  texto: string;
  titulo?: string;
}

export type Permiso =
  | 'workspace.read'
  | 'workspace.write'
  | 'process.spawn'
  | 'network'
  | 'terminal'
  | 'secrets'
  | 'events.publish'
  | 'events.subscribe';

/** Error que devuelve `invocar` cuando falla el backend o Core rechaza la petición. */
export interface ErrorArgos {
  codigo: string;
  mensaje: string;
}

/** Objeto que Core entrega a la interfaz de cada módulo. */
export interface ArgosApi {
  /** Versión de la API que implementa Core. */
  readonly api: string;
  readonly modulo: { readonly id: string; readonly version: string };

  readonly workspace: {
    actual(): Workspace | null;
    alCambiar(fn: (ws: Workspace | null) => void): Desuscribir;
  };

  /** Llama a un método del backend propio (sidecar o Wasm). Rechaza con un ErrorArgos. */
  invocar<T = unknown>(metodo: string, params?: unknown): Promise<T>;
  /** Escucha los eventos que emite el backend propio. */
  escuchar(evento: string, fn: (datos: unknown) => void): Desuscribir;

  /** Eventos entre módulos. Requieren events.publish y events.subscribe. */
  readonly eventos: {
    publicar(nombre: string, datos: unknown): void;
    suscribir(origen: string, nombre: string, fn: (datos: unknown) => void): Desuscribir;
  };

  /** Manejadores de los comandos declarados en contributes.commands. */
  readonly comandos: {
    manejar(id: string, fn: (args?: unknown) => unknown): Desuscribir;
  };

  /** Ajustes declarados en contributes.settings, con el valor del workspace activo. */
  readonly ajustes: {
    leer<T = unknown>(id: string): T | undefined;
    alCambiar(id: string, fn: (valor: unknown) => void): Desuscribir;
  };

  readonly permisos: {
    tiene(permiso: Permiso): boolean;
    alCambiar(fn: () => void): Desuscribir;
  };

  readonly avisos: {
    info(texto: string): void;
    error(texto: string): void;
    confirmar(texto: string): Promise<boolean>;
  };

  /** Requiere el permiso terminal. */
  readonly terminal: {
    /**
     * Solicita una pestaña de terminal. El directorio debe quedar dentro del
     * workspace actual (o la carpeta personal si no hay workspace).
     * El comando se ejecuta en la shell de inicio y la sesión termina cuando sale.
     */
    abrir(opciones?: OpcionesTerminal): Promise<void>;
  };

  readonly barra: {
    /** Segmentos que Core muestra después del nombre del módulo. */
    titulo(segmentos: string[]): void;
    /** Elementos que Core muestra en la barra de estado mientras el módulo está abierto. */
    estado(items: ItemEstado[]): void;
  };

  readonly ventana: {
    /** Estado recibido al abrir el módulo en una ventana desacoplada, o null. */
    estadoInicial(): unknown;
    /** Devuelve el estado que debe viajar a la ventana desacoplada. */
    alDesacoplar(fn: () => unknown): Desuscribir;
  };
}

/** Token para inyectar el objeto argos: `private argos = inject(ARGOS)`. */
export const ARGOS = new InjectionToken<ArgosApi>('ARGOS');

/** Nombre del elemento personalizado de un módulo: `argos.git` → `argos-git`. */
export function elementoDe(id: string): string {
  return id.replace('.', '-');
}

/**
 * Registra la interfaz del módulo como elemento personalizado.
 * Core crea el elemento, le asigna la propiedad `argos` y lo inserta en su panel.
 */
export async function registrarModulo(
  id: string,
  componente: Type<unknown>,
  providers: (Provider | EnvironmentProviders)[] = [],
): Promise<void> {
  const nombre = elementoDe(id);
  if (customElements.get(nombre)) return;
  let api: ArgosApi | undefined;
  const app = await createApplication({
    providers: [
      provideZonelessChangeDetection(),
      {
        provide: ARGOS,
        useFactory: () => {
          if (!api) throw new Error('Core no entregó el objeto argos antes de montar el módulo');
          return api;
        },
      },
      ...providers,
    ],
  });
  // NgElementConstructor se declara abstracto; en tiempo de ejecución es una clase completa.
  const Base = createCustomElement(componente, { injector: app.injector }) as unknown as {
    new (): HTMLElement;
  };
  class ElementoArgos extends Base {
    get argos(): ArgosApi | undefined {
      return api;
    }
    set argos(valor: ArgosApi | undefined) {
      api = valor;
    }
  }
  customElements.define(nombre, ElementoArgos);
}
