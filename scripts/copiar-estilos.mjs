// Copia los estilos globales compilados de Core al entorno de desarrollo del SDK.
// Uso: node scripts/copiar-estilos.mjs ../argos-core/dist/distribucion/browser
import { cpSync, mkdirSync, readdirSync, rmSync, copyFileSync } from 'node:fs';
import { join } from 'node:path';

const origen = process.argv[2];
if (!origen) throw new Error('Indica la carpeta browser de la compilación de Core');
const hoja = readdirSync(origen).find((n) => /^styles-[\w-]+\.css$/.test(n));
if (!hoja) throw new Error(`No hay styles-*.css en ${origen}`);
const destino = new URL('../entorno/estilos/', import.meta.url).pathname;
rmSync(destino, { recursive: true, force: true });
mkdirSync(destino, { recursive: true });
copyFileSync(join(origen, hoja), join(destino, 'core.css'));
cpSync(join(origen, 'media'), join(destino, 'media'), { recursive: true });
console.log(`Estilos de Core copiados desde ${hoja}`);
