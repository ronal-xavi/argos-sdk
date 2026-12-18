// Entorno de desarrollo: sirve la interfaz compilada de un módulo con los estilos de Core
// y un objeto argos que habla con el sidecar real por el protocolo 1.
import { createServer } from 'node:http';
import { spawn } from 'node:child_process';
import { createInterface } from 'node:readline';
import { existsSync, readFileSync, statSync, mkdirSync } from 'node:fs';
import { basename, extname, join, normalize, resolve, sep } from 'node:path';
import { tmpdir } from 'node:os';
import { validarManifiesto } from '../cli/lib/manifiesto.mjs';

const TIPOS = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.mjs': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.json': 'application/json',
  '.svg': 'image/svg+xml',
  '.woff2': 'font/woff2',
  '.png': 'image/png',
};
const ENTORNO = new URL('./', import.meta.url).pathname;

function dentro(raiz, relativa) {
  const ruta = normalize(join(raiz, decodeURIComponent(relativa)));
  return ruta === raiz || ruta.startsWith(raiz.endsWith(sep) ? raiz : raiz + sep) ? ruta : null;
}

function enviarArchivo(res, ruta) {
  if (!ruta || !existsSync(ruta) || !statSync(ruta).isFile()) {
    res.writeHead(404).end('No existe');
    return;
  }
  res.writeHead(200, {
    'content-type': TIPOS[extname(ruta)] ?? 'application/octet-stream',
    'cache-control': 'no-store',
  });
  res.end(readFileSync(ruta));
}

/** Lanza el sidecar y lo atiende como lo haría Core, con secretos en memoria. */
function sidecar(carpeta, m, alEvento) {
  const binario = join(carpeta, 'backend', 'target', 'release', basename(m.backend.entry));
  if (!existsSync(binario)) throw new Error(`Compila el backend: falta ${binario}`);
  const datos = join(tmpdir(), 'argos-entorno', m.id);
  mkdirSync(datos, { recursive: true });
  const proceso = spawn(binario, [], { cwd: datos, stdio: ['pipe', 'pipe', 'inherit'] });
  const pendientes = new Map();
  const secretos = new Map();
  let siguiente = 1;
  const enviar = (msg) => proceso.stdin.write(JSON.stringify(msg) + '\n');
  createInterface({ input: proceso.stdout }).on('line', (linea) => {
    const msg = JSON.parse(linea);
    if (msg.method === 'argos/evento') return alEvento(msg.params);
    if (msg.method?.startsWith('argos/secreto.')) {
      const { clave, valor } = msg.params;
      if (msg.method.endsWith('.leer')) return enviar({ jsonrpc: '2.0', id: msg.id, result: { valor: secretos.get(clave) ?? null } });
      if (msg.method.endsWith('.guardar')) secretos.set(clave, valor);
      else secretos.delete(clave);
      return enviar({ jsonrpc: '2.0', id: msg.id, result: null });
    }
    const espera = pendientes.get(msg.id);
    if (!espera) return;
    pendientes.delete(msg.id);
    if (msg.error) espera.rechazar({ codigo: msg.error.data?.codigo ?? 'sidecar', mensaje: msg.error.message });
    else espera.resolver(msg.result);
  });
  const llamar = (method, params) =>
    new Promise((resolver, rechazar) => {
      const id = siguiente++;
      pendientes.set(id, { resolver, rechazar });
      enviar({ jsonrpc: '2.0', id, method, params });
    });
  const listo = llamar('argos/iniciar', {
    protocolo: 1,
    core: 'entorno',
    modulo: { id: m.id, version: m.version },
    datos,
  });
  return {
    invocar: async (metodo, params, ws) => {
      await listo;
      return llamar(metodo, { contexto: { ws, permisos: m.permissions }, params });
    },
    cerrar: () => proceso.kill(),
  };
}

export function servir(carpeta, puerto) {
  const m = validarManifiesto(JSON.parse(readFileSync(join(carpeta, 'argos.json'), 'utf8')));
  const ui = resolve(carpeta, 'ui', existsSync(join(carpeta, 'ui', 'dist', 'browser')) ? 'dist/browser' : 'dist');
  const ws = { id: 'entorno', nombre: basename(carpeta), ruta: carpeta };
  const clientes = new Set();
  const backend =
    m.backend?.kind === 'sidecar'
      ? sidecar(carpeta, m, (evento) => {
          for (const c of clientes) c.write(`data: ${JSON.stringify(evento)}\n\n`);
        })
      : null;

  const servidor = createServer(async (req, res) => {
    const url = new URL(req.url, 'http://localhost');
    if (url.pathname === '/') return enviarArchivo(res, join(ENTORNO, 'index.html'));
    if (url.pathname === '/argos.json') return enviarArchivo(res, join(carpeta, 'argos.json'));
    if (url.pathname === '/contexto')
      return res.writeHead(200, { 'content-type': 'application/json' }).end(JSON.stringify({ ws }));
    if (url.pathname.startsWith('/estilos/'))
      return enviarArchivo(res, dentro(join(ENTORNO, 'estilos'), url.pathname.slice(9)));
    if (url.pathname.startsWith('/recursos/'))
      return enviarArchivo(res, dentro(join(carpeta, 'recursos'), url.pathname.slice(10)));
    if (url.pathname.startsWith('/ui/')) return enviarArchivo(res, dentro(ui, url.pathname.slice(4)));
    if (url.pathname === '/eventos') {
      res.writeHead(200, { 'content-type': 'text/event-stream', 'cache-control': 'no-store' });
      clientes.add(res);
      req.on('close', () => clientes.delete(res));
      return;
    }
    if (url.pathname === '/invocar' && req.method === 'POST') {
      let cuerpo = '';
      for await (const trozo of req) cuerpo += trozo;
      const { metodo, params } = JSON.parse(cuerpo || '{}');
      res.setHeader('content-type', 'application/json');
      if (!backend) return res.writeHead(400).end(JSON.stringify({ codigo: 'sin_backend', mensaje: 'El módulo no tiene sidecar' }));
      try {
        return res.end(JSON.stringify({ ok: await backend.invocar(metodo, params ?? null, ws) }));
      } catch (e) {
        return res.writeHead(400).end(JSON.stringify(e));
      }
    }
    res.writeHead(404).end('No existe');
  });
  servidor.listen(puerto, '127.0.0.1', () =>
    console.log(`Entorno de ${m.id} en http://localhost:${puerto}`),
  );
  process.on('SIGINT', () => {
    backend?.cerrar();
    process.exit(0);
  });
}
