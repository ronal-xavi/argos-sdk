import { existsSync, lstatSync, readdirSync, readFileSync } from 'node:fs';
import { basename, join, relative, sep } from 'node:path';

const IGNORADOS = new Set(['.DS_Store', 'Thumbs.db']);

/** Lee una carpeta entera y la coloca bajo `prefijo` dentro del paquete. */
function carpetaComo(carpeta, prefijo) {
  const archivos = new Map();
  const recorrer = (actual) => {
    for (const entrada of readdirSync(actual, { withFileTypes: true })) {
      if (IGNORADOS.has(entrada.name) || entrada.name.endsWith('.map')) continue;
      const ruta = join(actual, entrada.name);
      const info = lstatSync(ruta);
      if (info.isSymbolicLink()) throw new Error(`No se empaquetan enlaces simbólicos: ${ruta}`);
      if (info.isDirectory()) recorrer(ruta);
      else if (info.isFile())
        archivos.set(prefijo + relative(carpeta, ruta).split(sep).join('/'), readFileSync(ruta));
    }
  };
  recorrer(carpeta);
  return archivos;
}

function primeraCarpeta(candidatas) {
  return candidatas.find((c) => existsSync(c) && lstatSync(c).isDirectory());
}

function wasmEn(carpeta) {
  if (!existsSync(carpeta)) return undefined;
  const lista = readdirSync(carpeta).filter((n) => n.endsWith('.wasm'));
  if (lista.length > 1) throw new Error(`Hay varios .wasm en ${carpeta}; indica uno con --backend`);
  return lista[0] && join(carpeta, lista[0]);
}

/**
 * Reúne los archivos de un módulo con la disposición de un paquete:
 * argos.json, recursos/, ui/ (desde la salida de Angular) y el backend compilado.
 */
export function recogerArchivos(carpeta, opciones = {}) {
  const manifiesto = JSON.parse(readFileSync(join(carpeta, 'argos.json'), 'utf8'));
  const archivos = new Map([['argos.json', readFileSync(join(carpeta, 'argos.json'))]]);
  if (existsSync(join(carpeta, 'recursos')))
    for (const [r, b] of carpetaComo(join(carpeta, 'recursos'), 'recursos/')) archivos.set(r, b);

  if (manifiesto.ui) {
    const salida =
      opciones.ui ??
      primeraCarpeta([join(carpeta, 'ui', 'dist', 'browser'), join(carpeta, 'ui', 'dist')]);
    if (!salida) throw new Error('No encuentro la interfaz compilada. Compila ui/ o indica --ui.');
    for (const [r, b] of carpetaComo(salida, 'ui/')) archivos.set(r, b);
  }

  if (manifiesto.backend) {
    const { kind, entry } = manifiesto.backend;
    const origen =
      opciones.backend ??
      (kind === 'sidecar'
        ? join(carpeta, 'backend', 'target', 'release', basename(entry))
        : wasmEn(join(carpeta, 'backend', 'target', 'wasm32-unknown-unknown', 'release')));
    if (!origen || !existsSync(origen))
      throw new Error(
        `No encuentro el backend compilado (${origen ?? entry}). Compila backend/ o indica --backend.`,
      );
    archivos.set(entry, readFileSync(origen));
  }
  return { manifiesto, archivos };
}
