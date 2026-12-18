// Genera los archivos que se adjuntan al release del SDK: argos-sdk-<v>.tgz y argos-ui-<v>.tgz.
import { execFileSync } from 'node:child_process';
import { mkdirSync, readFileSync } from 'node:fs';

const raiz = new URL('..', import.meta.url).pathname;
const dist = new URL('../dist/', import.meta.url).pathname;
mkdirSync(dist, { recursive: true });
const version = (ruta) => JSON.parse(readFileSync(new URL(ruta, import.meta.url), 'utf8')).version;
const sdk = version('../package.json');
const ui = version('../bibliotecas/ui/package.json');
if (sdk !== ui) throw new Error(`Versiones distintas: SDK ${sdk} y @argos/ui ${ui}`);

const empaquetar = (carpeta) =>
  execFileSync('npm', ['pack', '--quiet', '--pack-destination', dist], {
    cwd: carpeta,
    encoding: 'utf8',
  })
    .trim()
    .split('\n')
    .at(-1);

console.log(empaquetar(raiz));
console.log(empaquetar(new URL('../bibliotecas/ui/', import.meta.url).pathname));
