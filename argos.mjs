import { validar } from './validar.mjs';
import { generateKeyPairSync, createPublicKey, sign, verify } from 'node:crypto';
import { readFileSync, writeFileSync, mkdirSync, existsSync, readdirSync } from 'node:fs';
import { join, dirname, resolve } from 'node:path';
import { homedir } from 'node:os';
import { fileURLToPath } from 'node:url';

const root = dirname(dirname(fileURLToPath(import.meta.url)));
const keys = join(homedir(), '.config', 'argos-sdk');
const pem = join(keys, 'editor.pem');
const publicFile = join(root, 'proyecto', 'catalogo', 'editor.pub');
function ensureKey() {
  mkdirSync(keys, { recursive: true, mode: 0o700 });
  if (!existsSync(pem)) {
    if (existsSync(publicFile)) throw Error('Falta la clave del editor de este catálogo');
    const pair = generateKeyPairSync('ed25519');
    writeFileSync(pem, pair.privateKey.export({ type: 'pkcs8', format: 'pem' }), {
      mode: 0o600,
      flag: 'wx',
    });
  }
  const pub = createPublicKey(readFileSync(pem));
  const raw = Buffer.from(pub.export({ format: 'jwk' }).x, 'base64url').toString('base64');
  if (existsSync(publicFile) && readFileSync(publicFile, 'utf8').trim() !== raw)
    throw Error('Otro editor firmó este catálogo');
  if (!existsSync(publicFile)) writeFileSync(publicFile, raw, { flag: 'wx' });
  return pub;
}
function pack(folder, pub, official = false) {
  const manifest = JSON.parse(readFileSync(join(folder, 'argos.json'), 'utf8'));
  validar(manifest);
  if (!official && manifest.bridge)
    throw Error('El adaptador integrado está reservado al catálogo');
  const data = { manifest };
  if (manifest.entry) {
    if (manifest.entry !== 'main.wasm') throw Error('Entrada inesperada');
    const bytes = readFileSync(join(folder, manifest.entry));
    if (!WebAssembly.validate(bytes)) throw Error('Wasm inválido');
    data.wasm = bytes.toString('base64');
  }
  const bytes = Buffer.from(JSON.stringify(data));
  const signature = sign(null, bytes, readFileSync(pem));
  if (!verify(null, bytes, pub, signature)) throw Error('Firma inválida');
  return { payload: bytes.toString('base64'), signature: signature.toString('base64') };
}
const [command, input, out] = process.argv.slice(2);
if (command === 'catalogo') {
  const pub = ensureKey();
  const compat = join(root, 'proyecto', 'catalogo', 'compatibilidad');
  const fuentes = [
    ['archivos', join(root, 'modulos', 'archivos')],
    ['repos', join(root, 'modulos', 'git')],
    ...readdirSync(compat, { withFileTypes: true })
      .filter((d) => d.isDirectory())
      .map((d) => [d.name, join(compat, d.name)]),
  ].sort(([a], [b]) => a.localeCompare(b));
  const all = fuentes.map(([, carpeta]) => pack(carpeta, pub, true));
  for (const [i, [nombre]] of fuentes.entries()) {
    writeFileSync(join(root, 'proyecto', 'catalogo', nombre + '.argos'), JSON.stringify(all[i]));
  }
  writeFileSync(join(root, 'proyecto', 'catalogo', 'indice.json'), JSON.stringify(all, null, 2));
  console.log(all.length, 'paquetes firmados');
} else if (command === 'empaquetar' && input && out) {
  const pkg = pack(resolve(input), ensureKey());
  writeFileSync(out, JSON.stringify(pkg), { flag: 'wx' });
  console.log(out);
} else if (command === 'verificar' && input) {
  const pkg = JSON.parse(readFileSync(input, 'utf8'));
  const data = Buffer.from(pkg.payload, 'base64');
  const pub = createPublicKey({
    key: {
      kty: 'OKP',
      crv: 'Ed25519',
      x: Buffer.from(readFileSync(publicFile, 'utf8').trim(), 'base64').toString('base64url'),
    },
    format: 'jwk',
  });
  if (!verify(null, data, pub, Buffer.from(pkg.signature, 'base64'))) throw Error('Firma inválida');
  validar(JSON.parse(data).manifest);
  console.log(JSON.parse(data).manifest.id);
} else
  throw Error('Uso: catalogo | empaquetar <carpeta> <archivo.argos> | verificar <archivo.argos>');
