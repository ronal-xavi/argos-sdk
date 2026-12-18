import {
  createPrivateKey,
  createPublicKey,
  generateKeyPairSync,
  sign,
  verify,
} from 'node:crypto';
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { homedir } from 'node:os';
import { join } from 'node:path';

/** Carpeta de la clave del editor. Nunca forma parte de un repositorio. */
export const CARPETA_CLAVE = join(homedir(), '.config', 'argos-sdk');
export const ARCHIVO_CLAVE = join(CARPETA_CLAVE, 'editor.pem');

/**
 * Clave privada Ed25519 del editor. En CI llega por la variable ARGOS_EDITOR_PEM;
 * en el equipo del editor, desde ~/.config/argos-sdk/editor.pem.
 */
export function clavePrivada() {
  const pem = process.env.ARGOS_EDITOR_PEM;
  if (pem) return createPrivateKey(pem);
  if (!existsSync(ARCHIVO_CLAVE))
    throw new Error(`Falta la clave del editor en ${ARCHIVO_CLAVE}. Créala con «argos clave crear».`);
  return createPrivateKey(readFileSync(ARCHIVO_CLAVE));
}

export function crearClave() {
  if (existsSync(ARCHIVO_CLAVE)) throw new Error(`Ya existe ${ARCHIVO_CLAVE}. No se reemplaza.`);
  mkdirSync(CARPETA_CLAVE, { recursive: true, mode: 0o700 });
  const par = generateKeyPairSync('ed25519');
  writeFileSync(ARCHIVO_CLAVE, par.privateKey.export({ type: 'pkcs8', format: 'pem' }), {
    mode: 0o600,
    flag: 'wx',
  });
  return publicaEnBase64(par.publicKey);
}

/** Los 32 bytes de la clave pública en base64, el formato que embebe Core. */
export function publicaEnBase64(clave = createPublicKey(clavePrivada())) {
  const publica = clave.type === 'private' ? createPublicKey(clave) : clave;
  return Buffer.from(publica.export({ format: 'jwk' }).x, 'base64url').toString('base64');
}

export function publicaDesdeBase64(base64) {
  const bytes = Buffer.from(base64.trim(), 'base64');
  if (bytes.length !== 32) throw new Error('La clave pública debe tener 32 bytes');
  return createPublicKey({
    key: { kty: 'OKP', crv: 'Ed25519', x: bytes.toString('base64url') },
    format: 'jwk',
  });
}

export function firmar(bytes, privada = clavePrivada()) {
  return sign(null, bytes, privada).toString('base64');
}

export function firmaValida(bytes, firmaBase64, publicaBase64) {
  try {
    return verify(null, bytes, publicaDesdeBase64(publicaBase64), Buffer.from(firmaBase64, 'base64'));
  } catch {
    return false;
  }
}
