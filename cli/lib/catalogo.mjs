import { exigirEsquema } from './esquemas.mjs';
import { firmar, firmaValida } from './clave.mjs';
import { sha256, verificarPaquete } from './paquete.mjs';

/** Días de vigencia de un catálogo recién generado. */
export const VIGENCIA_DIAS = 180;

/**
 * Datos que un paquete aporta al catálogo: la ficha del módulo y la entrada de su versión.
 * `url` es la dirección pública del archivo .argos.
 */
export function entradaDePaquete(bytes, url, publicaBase64) {
  const { manifiesto: m, contenido, archivos } = verificarPaquete(bytes, publicaBase64);
  return {
    modulo: {
      id: m.id,
      title: m.title,
      description: m.description,
      icon: 'data:image/svg+xml;base64,' + archivos.get(m.icon).toString('base64'),
    },
    version: {
      version: m.version,
      api: m.api,
      core: m.core,
      arch: contenido.arch,
      url,
      sha256: sha256(bytes),
      size: bytes.length,
      permissions: [...m.permissions].sort(),
    },
  };
}

/** Construye el documento del catálogo con el seq siguiente al anterior. */
export function construirCatalogo(modulos, anterior, ahora = new Date()) {
  const expira = new Date(ahora.getTime() + VIGENCIA_DIAS * 86_400_000);
  const catalogo = {
    format: 1,
    seq: (anterior?.seq ?? 0) + 1,
    generated: ahora.toISOString().replace(/\.\d+Z$/, 'Z'),
    expires: expira.toISOString().replace(/\.\d+Z$/, 'Z'),
    modules: [...modulos].sort((a, b) => a.id.localeCompare(b.id)),
  };
  return exigirEsquema('catalogo', catalogo);
}

export function serializarCatalogo(catalogo) {
  return Buffer.from(JSON.stringify(catalogo, null, 2) + '\n');
}

export function firmarCatalogo(bytes, privada) {
  return firmar(bytes, privada);
}

export function verificarCatalogo(bytes, firmaBase64, publicaBase64) {
  if (!firmaValida(bytes, firmaBase64, publicaBase64))
    throw new Error('La firma del catálogo no corresponde a la clave del editor');
  return exigirEsquema('catalogo', JSON.parse(bytes.toString('utf8')));
}
