import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { validar } from './validar.mjs';
const ejemplo = JSON.parse(readFileSync(new URL('ejemplo/argos.json', import.meta.url)));
test('catálogo compatible con API 1', () => {
  for (const p of JSON.parse(
    readFileSync(new URL('../proyecto/catalogo/indice.json', import.meta.url)),
  )) {
    validar(JSON.parse(Buffer.from(p.payload, 'base64')).manifest);
  }
});
test('rechaza identidades ambiguas, permisos sobrantes, tipos desconocidos y API posterior', () => {
  for (const cambio of [
    { publisher: 'otro' },
    { api: '^2.0.0' },
    { permissions: ['workspace.list'] },
    { views: [{ kind: 'html', label: 'Vista' }] },
    { entry: '../main.wasm' },
    { views: [] },
    { script: 'test' },
  ]) {
    assert.throws(() => validar({ ...ejemplo, ...cambio }));
  }
});

test('el ejecutor valida los tipos del ABI antes de ejecutar run', () => {
  const ejecutar = (bytes) =>
    spawnSync(
      process.execPath,
      [fileURLToPath(new URL('../proyecto/host/ejecutar.cjs', import.meta.url))],
      {
        input: JSON.stringify({ protocol: 1, id: 3, a: 6, b: 7, wasm: bytes.toString('base64') }),
        timeout: 4000,
      },
    );
  const bytes = readFileSync(new URL('./pruebas/main.wasm', import.meta.url));
  const salida = ejecutar(bytes);
  assert.equal(salida.status, 0);
  assert.deepEqual(JSON.parse(salida.stdout), { protocol: 1, id: 3, value: 42 });
  // Una función válida que recibe un f32 y un i32, y devuelve el segundo.
  const otro = Buffer.from(bytes);
  otro[13] = 0x7d;
  otro.set([1, 1, 1, 32, 1], 35);
  assert.equal(WebAssembly.validate(otro), true);
  assert.notEqual(ejecutar(otro).status, 0);
});

for (const [carpeta, id] of [
  ['archivos', 'archivos'],
  ['git', 'repos'],
]) {
  test(`el manifiesto de ${carpeta} coincide con el catálogo y la vista de Core`, () => {
    const leer = (ruta) => JSON.parse(readFileSync(new URL(ruta, import.meta.url), 'utf8'));
    const fuente = leer(`../modulos/${carpeta}/argos.json`);
    const vista = leer(`../modulos/${carpeta}/${id}.argos`);
    const paquete = leer(`../proyecto/catalogo/${id}.argos`);
    assert.equal(fuente.id, 'argos.' + id);
    assert.deepEqual(JSON.parse(Buffer.from(paquete.payload, 'base64')).manifest, fuente);
    assert.equal(vista.payload, paquete.payload);
    assert.equal(vista.signature, paquete.signature);
    assert.ok(vista.vista.length > 0);
    assert.ok(
      leer('../proyecto/catalogo/indice.json').some((p) => p.signature === paquete.signature),
    );
  });
}
