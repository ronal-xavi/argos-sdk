import { createRequire } from 'node:module';
import { readFileSync } from 'node:fs';

const require = createRequire(import.meta.url);
const Ajv = require('ajv');

const ajv = new Ajv({
  allErrors: true,
  allowUnionTypes: true,
  formats: { 'date-time': (s) => /^\d{4}-\d{2}-\d{2}T/.test(s) && !Number.isNaN(Date.parse(s)) },
});

function cargar(nombre) {
  return JSON.parse(readFileSync(new URL(`../../esquemas/${nombre}`, import.meta.url), 'utf8'));
}

const compilados = {
  manifiesto: ajv.compile(cargar('manifiesto.schema.json')),
  contenido: ajv.compile(cargar('contenido.schema.json')),
  catalogo: ajv.compile(cargar('catalogo.schema.json')),
  protocolo: ajv.compile(cargar('protocolo-sidecar.schema.json')),
};

/** Valida `valor` contra uno de los esquemas del SDK y lanza un error legible. */
export function exigirEsquema(nombre, valor) {
  const validar = compilados[nombre];
  if (!validar(valor)) {
    const lineas = validar.errors.map((e) => `  ${e.instancePath || '(raíz)'} ${e.message}`);
    throw new Error(`${nombre} inválido:\n${[...new Set(lineas)].join('\n')}`);
  }
  return valor;
}

export function cumpleEsquema(nombre, valor) {
  return compilados[nombre](valor);
}
