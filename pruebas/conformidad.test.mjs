// Pruebas de conformidad del SDK. Core usa paquetes generados con estas mismas funciones.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { generateKeyPairSync } from 'node:crypto';
import { mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { createRequire } from 'node:module';
import {
  validarManifiesto,
  exigirEsquema,
  cumpleEsquema,
  construirPaquete,
  verificarPaquete,
  refirmarPaquete,
  abrirPaquete,
  publicaEnBase64,
  entradaDePaquete,
  construirCatalogo,
  serializarCatalogo,
  firmarCatalogo,
  verificarCatalogo,
  crearModulo,
  PLANTILLAS,
  sha256,
} from '../cli/lib/index.mjs';

const require = createRequire(import.meta.url);
const { zipSync, unzipSync } = require('fflate');

const { privateKey: privada } = generateKeyPairSync('ed25519');
const publica = publicaEnBase64(privada);
const otra = publicaEnBase64(generateKeyPairSync('ed25519').privateKey);

const base = () => ({
  id: 'demo.hola',
  publisher: 'demo',
  version: '1.0.0',
  api: '^2.0.0',
  core: '>=0.2.0 <1.0.0',
  title: 'Hola',
  description: 'Saluda.',
  icon: 'recursos/icono.svg',
  ui: { element: 'demo-hola', entry: 'ui/main.js' },
  backend: { kind: 'sidecar', entry: 'backend/demo-hola' },
  contributes: {
    sidebar: [{ id: 'hola', label: 'Hola' }],
    commands: [{ id: 'demo.hola.saludar', label: 'Saludar', key: 'Cmd+Shift+H' }],
    settings: [{ id: 'nombre', label: 'Nombre', type: 'string', default: 'mundo' }],
  },
  activation: ['onOpen', 'onCommand'],
  permissions: ['workspace.read'],
});

const ICONO = Buffer.from('<svg xmlns="http://www.w3.org/2000/svg"/>');
function archivosDe(m) {
  return new Map([
    ['argos.json', Buffer.from(JSON.stringify(m))],
    ['recursos/icono.svg', ICONO],
    ['ui/main.js', Buffer.from('customElements.define("demo-hola", class extends HTMLElement {})')],
    ['ui/chunk-a.js', Buffer.from('export const a = 1;')],
    ['backend/demo-hola', Buffer.from('#!binario')],
  ]);
}

test('acepta un manifiesto completo', () => {
  assert.doesNotThrow(() => validarManifiesto(base()));
});

test('rechaza manifiestos incoherentes', () => {
  const casos = [
    (m) => (m.publisher = 'otro'),
    (m) => (m.api = '^1.0.0'),
    (m) => (m.core = 'no es un rango'),
    (m) => (m.ui.element = 'demo-otro'),
    (m) => (m.ui.entry = 'ui/../main.js'),
    (m) => (m.icon = '../icono.svg'),
    (m) => (m.contributes.commands[0].id = 'otro.mod.saludar'),
    (m) => m.contributes.sidebar.push({ id: 'hola', label: 'Otra' }),
    (m) => (m.contributes.views = [{ kind: 'text', label: 'Texto', text: 'x' }]),
    (m) => (m.permissions = ['root']),
    (m) => (m.backend = { kind: 'wasm', entry: 'backend/main.wasm' }) && m.permissions.push('network'),
    (m) => delete m.backend && m.permissions.push('process.spawn'),
    (m) => (m.contributes.sidebar = []),
    (m) => (m.script = 'x'),
    (m) => (m.contributes.settings = [{ id: 'modo', label: 'Modo', type: 'enum', default: 'c', options: ['a', 'b'] }]),
    (m) => (m.core = '>=0.2.0 || >=1.0.0'),
    (m) => (m.core = '0.2.0 - 1.0.0'),
  ];
  for (const cambiar of casos) {
    const m = base();
    cambiar(m);
    assert.throws(() => validarManifiesto(m), undefined, JSON.stringify(m));
  }
});

test('las vistas declarativas exigen sus permisos y backend', () => {
  const m = base();
  delete m.ui;
  delete m.backend;
  m.contributes.views = [{ kind: 'tree', label: 'Archivos' }];
  m.permissions = [];
  assert.throws(() => validarManifiesto(m), /workspace.read|tree/);
  m.permissions = ['workspace.read'];
  assert.doesNotThrow(() => validarManifiesto(m));
  m.contributes.views = [
    { kind: 'form', label: 'Sumar', method: 'sumar', fields: [{ id: 'a', label: 'A', type: 'integer' }] },
  ];
  assert.throws(() => validarManifiesto(m), /backend/);
});

test('empaqueta, verifica y detecta cualquier alteración', () => {
  const { bytes, contenido } = construirPaquete({ archivos: archivosDe(base()), arch: 'aarch64-apple-darwin', privada });
  const { manifiesto } = verificarPaquete(bytes, publica);
  assert.equal(manifiesto.id, 'demo.hola');
  assert.equal(contenido.files['ui/main.js'].sha256, sha256(archivosDe(base()).get('ui/main.js')));
  assert.throws(() => verificarPaquete(bytes, otra), /firma/);

  const partes = unzipSync(new Uint8Array(bytes));
  const rehacer = (cambio) => {
    const copia = { ...partes };
    cambio(copia);
    return Buffer.from(zipSync(copia));
  };
  assert.throws(() => verificarPaquete(rehacer((p) => (p['ui/main.js'] = Buffer.from('otro'))), publica), /huella/);
  assert.throws(() => verificarPaquete(rehacer((p) => (p['ui/extra.js'] = Buffer.from('x'))), publica), /no declarado/);
  assert.throws(() => verificarPaquete(rehacer((p) => delete p['ui/chunk-a.js']), publica), /Falta/);
  assert.throws(() => verificarPaquete(rehacer((p) => delete p['firma.sig']), publica), /firmado/);
  assert.throws(() => verificarPaquete(Buffer.from('no es zip'), publica), /ZIP/);
});

test('el mismo contenido produce los mismos bytes y se puede volver a firmar', () => {
  const a = construirPaquete({ archivos: archivosDe(base()), arch: 'aarch64-apple-darwin', privada }).bytes;
  const b = construirPaquete({ archivos: archivosDe(base()), arch: 'aarch64-apple-darwin', privada }).bytes;
  assert.equal(sha256(a), sha256(b));
  const sinFirma = construirPaquete({ archivos: archivosDe(base()), arch: 'aarch64-apple-darwin', privada: null }).bytes;
  assert.equal(abrirPaquete(sinFirma).firma, null);
  assert.doesNotThrow(() => verificarPaquete(refirmarPaquete(sinFirma, privada), publica));
});

test('rechaza rutas peligrosas, archivos faltantes y sidecar sin arquitectura', () => {
  const m = base();
  for (const ruta of ['../fuera', '/abs', 'ui//doble', 'contenido.json', 'a\\b']) {
    const archivos = archivosDe(m);
    archivos.set(ruta, Buffer.from('x'));
    assert.throws(() => construirPaquete({ archivos, arch: 'aarch64-apple-darwin', privada }), /Ruta|inválido/, ruta);
  }
  const sinUi = archivosDe(m);
  sinUi.delete('ui/main.js');
  assert.throws(() => construirPaquete({ archivos: sinUi, arch: 'any', privada }), /Faltan/);
  const { bytes } = construirPaquete({ archivos: archivosDe(m), arch: 'any', privada });
  assert.throws(() => verificarPaquete(bytes, publica), /arquitectura/);
});

test('el catálogo se firma, se valida y avanza su seq', () => {
  const { bytes } = construirPaquete({ archivos: archivosDe(base()), arch: 'aarch64-apple-darwin', privada });
  const url = 'https://github.com/demo/argos-modulo-hola/releases/download/v1.0.0/demo.hola-1.0.0-aarch64-apple-darwin.argos';
  const { modulo, version } = entradaDePaquete(bytes, url, publica);
  assert.equal(version.sha256, sha256(bytes));
  assert.match(modulo.icon, /^data:image\/svg\+xml;base64,/);
  const ficha = { ...modulo, repository: 'https://github.com/demo/argos-modulo-hola', versions: [version] };
  const ahora = new Date('2026-12-20T10:00:00Z');
  const catalogo = construirCatalogo([ficha], { seq: 41 }, ahora);
  assert.equal(catalogo.seq, 42);
  assert.equal(catalogo.expires, '2027-06-18T10:00:00Z');
  const serializado = serializarCatalogo(catalogo);
  const firma = firmarCatalogo(serializado, privada);
  assert.equal(verificarCatalogo(serializado, firma, publica).seq, 42);
  assert.throws(() => verificarCatalogo(Buffer.concat([serializado, Buffer.from(' ')]), firma, publica), /firma/);
  assert.throws(() => exigirEsquema('catalogo', { ...catalogo, modules: [{ ...ficha, versions: [{ ...version, url: 'http://inseguro/x.argos' }] }] }));
});

test('los mensajes del protocolo del sidecar cumplen el esquema', () => {
  const validos = [
    { jsonrpc: '2.0', id: 1, method: 'argos/iniciar', params: { protocolo: 1, core: '0.2.0', modulo: { id: 'demo.hola', version: '1.0.0' }, datos: '/tmp/d' } },
    { jsonrpc: '2.0', id: 7, method: 'saludar', params: { contexto: { ws: null, permisos: [] }, params: { nombre: 'Ana' } } },
    { jsonrpc: '2.0', method: 'argos/evento', params: { evento: 'saludo', datos: { texto: 'hola' } } },
    { jsonrpc: '2.0', id: 's1', method: 'argos/secreto.leer', params: { clave: 'github' } },
    { jsonrpc: '2.0', id: 7, result: { texto: 'hola' } },
    { jsonrpc: '2.0', id: 7, error: { code: -32000, message: 'No', data: { codigo: 'permiso_denegado' } } },
    { jsonrpc: '2.0', method: 'argos/detener' },
  ];
  for (const m of validos) assert.ok(cumpleEsquema('protocolo', m), JSON.stringify(m));
  const invalidos = [
    { jsonrpc: '1.0', id: 1, method: 'x', params: { contexto: { ws: null, permisos: [] } } },
    { jsonrpc: '2.0', id: 7, method: 'saludar', params: { nombre: 'sin contexto' } },
    { jsonrpc: '2.0', id: 's1', method: 'argos/secreto.leer', params: { clave: 'con espacios' } },
    { jsonrpc: '2.0', id: 1, method: 'argos/iniciar', params: { protocolo: 2, core: 'x', modulo: { id: 'a', version: '1' }, datos: '/' } },
  ];
  for (const m of invalidos) assert.ok(!cumpleEsquema('protocolo', m), JSON.stringify(m));
});

test('cada plantilla genera un módulo con un manifiesto válido', () => {
  for (const tipo of PLANTILLAS) {
    const destino = mkdtempSync(join(tmpdir(), 'argos-plantilla-'));
    try {
      crearModulo(tipo, 'demo.mi-modulo', join(destino, 'm'));
      const m = JSON.parse(readFileSync(join(destino, 'm', 'argos.json'), 'utf8'));
      assert.doesNotThrow(() => validarManifiesto(m), tipo);
      assert.equal(m.title, 'Mi Modulo');
      const ignorados = readFileSync(join(destino, 'm', '.gitignore'), 'utf8');
      assert.match(ignorados, /node_modules/);
      const flujo = readFileSync(join(destino, 'm', '.github', 'workflows', 'publicar.yml'), 'utf8');
      assert.doesNotMatch(flujo, /__SDK__/);
    } finally {
      rmSync(destino, { recursive: true, force: true });
    }
  }
});

test('los ejemplos tienen manifiestos válidos', () => {
  for (const ejemplo of ['lector', 'calculo', 'resultados']) {
    const m = JSON.parse(readFileSync(new URL(`../ejemplos/${ejemplo}/argos.json`, import.meta.url), 'utf8'));
    assert.doesNotThrow(() => validarManifiesto(m), ejemplo);
  }
});
