import { existsSync, mkdirSync, readdirSync, readFileSync, statSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { elementoDe } from './manifiesto.mjs';

export const PLANTILLAS = ['ui', 'wasm', 'sidecar'];
const RAIZ = new URL('../../plantillas/', import.meta.url);
const VERSION_SDK = JSON.parse(readFileSync(new URL('../../package.json', import.meta.url), 'utf8')).version;
// npm no publica .gitignore ni algunas carpetas ocultas: en la plantilla llevan «_».
const RENOMBRES = { _gitignore: '.gitignore', _github: '.github' };
const BINARIOS = /\.(png|ico|woff2?|wasm)$/;

function titulo(nombre) {
  return nombre
    .split('-')
    .map((p) => p.charAt(0).toUpperCase() + p.slice(1))
    .join(' ');
}

/** Copia una plantilla en `destino` y sustituye los marcadores con los datos del módulo. */
export function crearModulo(tipo, id, destino) {
  if (!PLANTILLAS.includes(tipo)) throw new Error(`Tipo desconocido. Usa uno de: ${PLANTILLAS.join(', ')}`);
  if (!/^[a-z][a-z0-9-]{1,31}\.[a-z][a-z0-9-]{1,47}$/.test(id))
    throw new Error('El id debe tener la forma editor.nombre, en minúsculas');
  if (existsSync(destino) && readdirSync(destino).filter((n) => n !== '.git').length)
    throw new Error(`${destino} ya existe y no está vacía`);
  const [publisher, nombre] = id.split('.');
  const marcadores = {
    __ID__: id,
    __PUBLISHER__: publisher,
    __NOMBRE__: nombre,
    __TITULO__: titulo(nombre),
    __ELEMENTO__: elementoDe(id),
    __BINARIO__: elementoDe(id),
    __SDK__: VERSION_SDK,
  };
  const copiar = (origen, hacia) => {
    mkdirSync(hacia, { recursive: true });
    for (const entrada of readdirSync(origen)) {
      const desde = join(origen, entrada);
      const nombreFinal = RENOMBRES[entrada] ?? entrada;
      if (statSync(desde).isDirectory()) copiar(desde, join(hacia, nombreFinal));
      else if (BINARIOS.test(entrada)) writeFileSync(join(hacia, nombreFinal), readFileSync(desde));
      else {
        let texto = readFileSync(desde, 'utf8');
        for (const [marca, valor] of Object.entries(marcadores)) texto = texto.split(marca).join(valor);
        writeFileSync(join(hacia, nombreFinal), texto);
      }
    }
  };
  copiar(new URL(tipo + '/', RAIZ).pathname, destino);
  return marcadores;
}
