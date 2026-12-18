import { createRequire } from 'node:module';
import { exigirEsquema } from './esquemas.mjs';

const require = createRequire(import.meta.url);
const semver = require('semver');

/** Versión de la API de módulos que describe este SDK. */
export const API = '2.0.0';

/** Nombre del elemento personalizado que corresponde a un id: `argos.git` → `argos-git`. */
export function elementoDe(id) {
  return id.replace('.', '-');
}

const SOLO_NATIVOS = ['process.spawn', 'network', 'terminal', 'secrets'];

/**
 * Valida un manifiesto de API 2. Comprueba el esquema y las reglas que un esquema
 * no puede expresar. Lanza un Error con todos los problemas encontrados.
 */
export function validarManifiesto(m) {
  exigirEsquema('manifiesto', m);
  const problemas = [];
  const c = m.contributes ?? {};
  const vistas = c.views ?? [];
  const comandos = c.commands ?? [];
  const permisos = new Set(m.permissions);

  if (!m.id.startsWith(m.publisher + '.')) problemas.push('id debe empezar por publisher.');
  for (const campo of ['api', 'core'])
    if (m[campo].includes('||') || m[campo].includes(' - '))
      problemas.push(`${campo}: Core no admite rangos con || ni con «a - b».`);
  const minima = semver.validRange(m.api) && semver.minVersion(m.api);
  if (!minima || minima.major !== 2) problemas.push('api debe ser un rango de la versión 2.');
  if (!semver.validRange(m.core)) problemas.push('core no es un rango semver válido.');

  if (Boolean(m.ui) === vistas.length > 0)
    problemas.push('Declara ui o contributes.views, exactamente uno de los dos.');
  if (m.ui && m.ui.element !== elementoDe(m.id))
    problemas.push(`ui.element debe ser «${elementoDe(m.id)}».`);

  const repetidos = (lista, nombre) => {
    const ids = lista.map((x) => x.id);
    if (new Set(ids).size !== ids.length) problemas.push(`Hay ${nombre} con id repetido.`);
  };
  repetidos(c.sidebar ?? [], 'entradas de barra lateral');
  repetidos(comandos, 'comandos');
  repetidos(c.settings ?? [], 'ajustes');
  for (const comando of comandos)
    if (!comando.id.startsWith(m.id + '.'))
      problemas.push(`El comando ${comando.id} debe empezar por «${m.id}.».`);
  const teclas = comandos.filter((x) => x.key).map((x) => x.key);
  if (new Set(teclas).size !== teclas.length) problemas.push('Hay atajos repetidos.');
  for (const ajuste of c.settings ?? [])
    if (ajuste.type === 'enum' && !ajuste.options.includes(ajuste.default))
      problemas.push(`El ajuste ${ajuste.id} tiene un valor por defecto fuera de sus opciones.`);

  if (m.activation.includes('onCommand') && comandos.length === 0)
    problemas.push('onCommand requiere al menos un comando.');
  if (m.activation.includes('onOpen') && !(c.sidebar ?? []).length)
    problemas.push('onOpen requiere al menos una entrada en contributes.sidebar.');

  for (const vista of vistas) {
    if (vista.kind === 'tree' && !permisos.has('workspace.read'))
      problemas.push('Una vista tree necesita el permiso workspace.read.');
    if (vista.kind === 'events' && !permisos.has('events.subscribe'))
      problemas.push('Una vista events necesita el permiso events.subscribe.');
    if (vista.kind === 'form') {
      if (!m.backend) problemas.push('Una vista form necesita un backend.');
      if (vista.publish && !permisos.has('events.publish'))
        problemas.push('Una vista form que publica necesita el permiso events.publish.');
    }
  }
  if (m.backend?.kind === 'wasm')
    for (const p of SOLO_NATIVOS)
      if (permisos.has(p)) problemas.push(`Un backend Wasm no puede pedir ${p}.`);
  if (!m.backend)
    for (const p of SOLO_NATIVOS.filter((p) => p !== 'terminal'))
      if (permisos.has(p)) problemas.push(`El permiso ${p} necesita un backend.`);

  if (problemas.length) throw new Error('Manifiesto inválido:\n  ' + problemas.join('\n  '));
  return m;
}
