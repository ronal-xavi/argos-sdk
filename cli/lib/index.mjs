// API programática del SDK. La usan el CLI y los scripts de argos-catalogo.
export { API, elementoDe, validarManifiesto } from './manifiesto.mjs';
export { exigirEsquema, cumpleEsquema } from './esquemas.mjs';
export {
  clavePrivada,
  crearClave,
  publicaEnBase64,
  publicaDesdeBase64,
  firmar,
  firmaValida,
  ARCHIVO_CLAVE,
} from './clave.mjs';
export {
  construirPaquete,
  abrirPaquete,
  verificarPaquete,
  refirmarPaquete,
  nombrePaquete,
  rutaValida,
  sha256,
} from './paquete.mjs';
export {
  entradaDePaquete,
  construirCatalogo,
  serializarCatalogo,
  firmarCatalogo,
  verificarCatalogo,
  VIGENCIA_DIAS,
} from './catalogo.mjs';
export { recogerArchivos } from './recoger.mjs';
export { crearModulo, PLANTILLAS } from './plantillas.mjs';
