import { createRequire } from 'node:module';
import { readFileSync } from 'node:fs';
const require = createRequire(import.meta.url);
const Ajv = require('ajv');
const semver = require('semver');
const valida = new Ajv({ allErrors: true }).compile(
  JSON.parse(readFileSync(new URL('manifest.schema.json', import.meta.url), 'utf8')),
);
export function validar(m) {
  if (!valida(m))
    throw Error(valida.errors.map((e) => e.instancePath + ' ' + e.message).join('\n'));
  if (!m.id.startsWith(m.publisher + '.') || !semver.satisfies('1.0.0', m.api))
    throw Error('Editor o versión de API incompatible');
  if (new Set(m.settings.map((a) => a.id)).size !== m.settings.length)
    throw Error('Ajuste repetido');
  const requeridos = new Set();
  for (const v of m.views) {
    if (v.kind === 'tree') {
      requeridos.add('workspace.list');
      requeridos.add('documents.open');
    }
    if (v.kind === 'wasm') {
      requeridos.add('wasm.run');
      if (v.publish) requeridos.add('events.publish');
    }
    if (v.kind === 'events') requeridos.add('events.subscribe');
    if (v.kind === 'native') requeridos.add('native.compat');
  }
  if (m.permissions.length !== requeridos.size || m.permissions.some((p) => !requeridos.has(p)))
    throw Error('Permisos diferentes de los requeridos');
  if (!!m.entry !== requeridos.has('wasm.run')) throw Error('Entrada Wasm inconsistente');
  if (
    !!m.bridge !== requeridos.has('native.compat') ||
    (m.bridge && (m.id !== 'argos.' + m.bridge || m.views.length !== 1))
  )
    throw Error('Adaptador incompatible');
}
