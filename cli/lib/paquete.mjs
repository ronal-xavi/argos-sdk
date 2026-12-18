import { createHash } from 'node:crypto';
import { createRequire } from 'node:module';
import { exigirEsquema } from './esquemas.mjs';
import { validarManifiesto } from './manifiesto.mjs';
import { firmar, firmaValida } from './clave.mjs';

const require = createRequire(import.meta.url);
const { zipSync, unzipSync } = require('fflate');

export const MAX_ARCHIVOS = 2000;
export const MAX_TOTAL = 300 * 1024 * 1024;
const RESERVADOS = new Set(['contenido.json', 'firma.sig']);
// 1980-01-01, la fecha mínima de ZIP: el mismo contenido produce los mismos bytes.
const FECHA = new Date(1980, 0, 1);

export const sha256 = (bytes) => createHash('sha256').update(bytes).digest('hex');

export function rutaValida(ruta) {
  return (
    typeof ruta === 'string' &&
    ruta.length > 0 &&
    ruta.length <= 240 &&
    !ruta.startsWith('/') &&
    !ruta.includes('\\') &&
    !ruta.includes('\0') &&
    ruta.split('/').every((p) => p !== '' && p !== '.' && p !== '..')
  );
}

/** Nombre estándar del archivo de un paquete. */
export function nombrePaquete(m, arch) {
  return `${m.id}-${m.version}-${arch}.argos`;
}

/**
 * Construye el ZIP de un paquete. `archivos` es un Map de ruta dentro del paquete a bytes,
 * e incluye argos.json. Si `privada` es null, el paquete queda sin firma.
 */
export function construirPaquete({ archivos, arch, privada }) {
  const manifiesto = JSON.parse(Buffer.from(archivos.get('argos.json') ?? '').toString('utf8'));
  validarManifiesto(manifiesto);
  if (archivos.size > MAX_ARCHIVOS) throw new Error(`El paquete supera ${MAX_ARCHIVOS} archivos`);
  let total = 0;
  const files = {};
  for (const ruta of [...archivos.keys()].sort()) {
    if (!rutaValida(ruta) || RESERVADOS.has(ruta)) throw new Error(`Ruta no permitida: ${ruta}`);
    const bytes = archivos.get(ruta);
    total += bytes.length;
    files[ruta] = { sha256: sha256(bytes), size: bytes.length };
  }
  if (total > MAX_TOTAL) throw new Error('El paquete supera 300 MB');
  exigirArchivosDeclarados(manifiesto, archivos);
  const contenido = exigirEsquema('contenido', {
    format: 2,
    id: manifiesto.id,
    version: manifiesto.version,
    arch,
    files,
  });
  const bytesContenido = Buffer.from(JSON.stringify(contenido, null, 2) + '\n');
  const entradas = { 'contenido.json': [bytesContenido, { mtime: FECHA }] };
  if (privada) entradas['firma.sig'] = [Buffer.from(firmar(bytesContenido, privada)), { mtime: FECHA }];
  for (const ruta of Object.keys(files)) {
    const opciones = { mtime: FECHA, level: 6 };
    if (manifiesto.backend?.kind === 'sidecar' && ruta === manifiesto.backend.entry)
      Object.assign(opciones, { os: 3, attrs: (0o100755 << 16) >>> 0 });
    entradas[ruta] = [archivos.get(ruta), opciones];
  }
  return { bytes: Buffer.from(zipSync(entradas)), manifiesto, contenido };
}

function exigirArchivosDeclarados(m, archivos) {
  const faltan = [m.icon, m.ui?.entry, m.backend?.entry].filter((r) => r && !archivos.has(r));
  if (faltan.length) throw new Error('Faltan archivos declarados en argos.json: ' + faltan.join(', '));
  if (archivos.get(m.icon).length > 8192) throw new Error('El icono no puede superar 8 KB');
}

/** Abre un paquete y devuelve sus partes sin comprobar la firma. */
export function abrirPaquete(bytes) {
  let archivos;
  try {
    archivos = unzipSync(new Uint8Array(bytes));
  } catch {
    throw new Error('El archivo no es un paquete .argos válido (ZIP ilegible)');
  }
  const leer = (ruta) => {
    const b = archivos[ruta];
    if (!b) throw new Error(`Falta ${ruta} en el paquete`);
    return Buffer.from(b);
  };
  const bytesContenido = leer('contenido.json');
  const contenido = exigirEsquema('contenido', JSON.parse(bytesContenido.toString('utf8')));
  const firma = archivos['firma.sig'] ? Buffer.from(archivos['firma.sig']).toString('utf8').trim() : null;
  const datos = new Map();
  for (const [ruta, b] of Object.entries(archivos)) {
    if (ruta.endsWith('/') || RESERVADOS.has(ruta)) continue;
    if (!rutaValida(ruta)) throw new Error(`Ruta no permitida en el paquete: ${ruta}`);
    datos.set(ruta, Buffer.from(b));
  }
  return { contenido, bytesContenido, firma, archivos: datos };
}

/**
 * Verifica un paquete completo: firma, lista de archivos, hashes y manifiesto.
 * Devuelve { manifiesto, contenido } o lanza un error.
 */
export function verificarPaquete(bytes, publicaBase64) {
  const { contenido, bytesContenido, firma, archivos } = abrirPaquete(bytes);
  if (!firma) throw new Error('El paquete no está firmado');
  if (!firmaValida(bytesContenido, firma, publicaBase64))
    throw new Error('La firma del paquete no corresponde a la clave del editor');
  const declarados = Object.keys(contenido.files);
  for (const ruta of archivos.keys())
    if (!(ruta in contenido.files)) throw new Error(`Archivo no declarado: ${ruta}`);
  for (const ruta of declarados) {
    const b = archivos.get(ruta);
    if (!b) throw new Error(`Falta el archivo declarado ${ruta}`);
    const esperado = contenido.files[ruta];
    if (b.length !== esperado.size || sha256(b) !== esperado.sha256)
      throw new Error(`El archivo ${ruta} no coincide con su huella`);
  }
  const manifiesto = validarManifiesto(JSON.parse(archivos.get('argos.json')?.toString('utf8') ?? 'null'));
  if (manifiesto.id !== contenido.id || manifiesto.version !== contenido.version)
    throw new Error('argos.json no coincide con contenido.json');
  exigirArchivosDeclarados(manifiesto, archivos);
  if (manifiesto.backend?.kind === 'sidecar' && contenido.arch === 'any')
    throw new Error('Un paquete con sidecar debe declarar su arquitectura');
  return { manifiesto, contenido, archivos };
}

/** Vuelve a firmar un paquete existente sin tocar su contenido. */
export function refirmarPaquete(bytes, privada) {
  const archivos = unzipSync(new Uint8Array(bytes));
  const contenido = Buffer.from(archivos['contenido.json'] ?? '');
  if (!contenido.length) throw new Error('Falta contenido.json en el paquete');
  const entradas = {};
  for (const [ruta, b] of Object.entries(archivos)) if (ruta !== 'firma.sig') entradas[ruta] = [b, { mtime: FECHA }];
  entradas['firma.sig'] = [Buffer.from(firmar(contenido, privada)), { mtime: FECHA }];
  return Buffer.from(zipSync(entradas));
}
