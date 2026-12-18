#!/usr/bin/env node
// CLI del SDK de Argos (API 2).
import { readFileSync, writeFileSync, mkdirSync, existsSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { parseArgs } from 'node:util';
import {
  clavePrivada,
  crearClave,
  publicaEnBase64,
  construirPaquete,
  verificarPaquete,
  refirmarPaquete,
  nombrePaquete,
  recogerArchivos,
  validarManifiesto,
  crearModulo,
  PLANTILLAS,
} from './lib/index.mjs';

const AYUDA = `Uso: argos <comando>

  nuevo <${PLANTILLAS.join('|')}> <editor.nombre> [carpeta]   Crea un módulo desde una plantilla
  validar [carpeta]                                      Valida argos.json
  empaquetar [carpeta] [--ui dir] [--backend archivo]    Genera dist/<id>-<versión>-<arch>.argos firmado
             [--salida dir] [--arch aarch64-apple-darwin] [--sin-firma]
  firmar <archivo.argos>                                 Vuelve a firmar un paquete
  verificar <archivo.argos> [--clave base64]             Comprueba estructura, huellas y firma
  clave publica | clave crear                            Muestra o crea la clave del editor
  entorno [carpeta] [--puerto 4400]                      Sirve el módulo con los estilos de Core

La clave privada se lee de ARGOS_EDITOR_PEM o de ~/.config/argos-sdk/editor.pem.`;

function principal(argv) {
  const { values, positionals } = parseArgs({
    args: argv,
    allowPositionals: true,
    options: {
      ui: { type: 'string' },
      backend: { type: 'string' },
      salida: { type: 'string' },
      arch: { type: 'string' },
      clave: { type: 'string' },
      puerto: { type: 'string' },
      'sin-firma': { type: 'boolean' },
      ayuda: { type: 'boolean', short: 'h' },
    },
  });
  const [comando, ...resto] = positionals;
  if (!comando || values.ayuda) return console.log(AYUDA);

  switch (comando) {
    case 'nuevo': {
      const [tipo, id, carpeta] = resto;
      if (!tipo || !id) throw new Error('Uso: argos nuevo <tipo> <editor.nombre> [carpeta]');
      const destino = resolve(carpeta ?? 'argos-modulo-' + id.split('.')[1]);
      crearModulo(tipo, id, destino);
      return console.log(`Módulo ${id} creado en ${destino}`);
    }
    case 'validar': {
      const carpeta = resolve(resto[0] ?? '.');
      const m = validarManifiesto(JSON.parse(readFileSync(join(carpeta, 'argos.json'), 'utf8')));
      return console.log(`${m.id} ${m.version}: manifiesto válido`);
    }
    case 'empaquetar': {
      const carpeta = resolve(resto[0] ?? '.');
      const { manifiesto, archivos } = recogerArchivos(carpeta, {
        ui: values.ui && resolve(values.ui),
        backend: values.backend && resolve(values.backend),
      });
      const arch =
        values.arch ?? (manifiesto.backend?.kind === 'sidecar' ? 'aarch64-apple-darwin' : 'any');
      const { bytes } = construirPaquete({
        archivos,
        arch,
        privada: values['sin-firma'] ? null : clavePrivada(),
      });
      const salida = resolve(values.salida ?? join(carpeta, 'dist'));
      mkdirSync(salida, { recursive: true });
      const archivo = join(salida, nombrePaquete(manifiesto, arch));
      writeFileSync(archivo, bytes);
      if (!values['sin-firma']) verificarPaquete(bytes, publicaEnBase64());
      return console.log(archivo);
    }
    case 'firmar': {
      const [archivo] = resto;
      if (!archivo || !existsSync(archivo)) throw new Error('Uso: argos firmar <archivo.argos>');
      const bytes = refirmarPaquete(readFileSync(archivo), clavePrivada());
      verificarPaquete(bytes, publicaEnBase64());
      writeFileSync(archivo, bytes);
      return console.log(`${archivo} firmado`);
    }
    case 'verificar': {
      const [archivo] = resto;
      if (!archivo) throw new Error('Uso: argos verificar <archivo.argos>');
      const publica = values.clave ?? process.env.ARGOS_EDITOR_PUB ?? publicaEnBase64();
      const { manifiesto, contenido } = verificarPaquete(readFileSync(archivo), publica);
      return console.log(
        `${manifiesto.id} ${manifiesto.version} ${contenido.arch}: firma y contenido correctos`,
      );
    }
    case 'clave': {
      if (resto[0] === 'crear') return console.log(crearClave());
      if (resto[0] === 'publica') return console.log(publicaEnBase64());
      throw new Error('Uso: argos clave publica | argos clave crear');
    }
    case 'entorno': {
      return import('../entorno/servidor.mjs').then(({ servir }) =>
        servir(resolve(resto[0] ?? '.'), Number(values.puerto ?? 4400)),
      );
    }
    default:
      throw new Error(`Comando desconocido: ${comando}\n\n${AYUDA}`);
  }
}

try {
  await principal(process.argv.slice(2));
} catch (e) {
  console.error(e.message);
  process.exit(1);
}
