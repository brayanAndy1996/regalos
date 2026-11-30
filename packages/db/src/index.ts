// API pública de @regalos/db (spec 004, plan.md «Contratos»): sin acceso a la base fuera de un envoltorio.
export { cerrarDb, comprobarConexion, type Tx } from './conexion.js';
export { dbParaBoss } from './adaptador-boss.js';
export {
  ContextoAlterado,
  ErrorContexto,
  TransaccionTerminada,
  crearContextoPlataforma,
  crearContextoTienda,
  type ContextoPlataforma,
  type ContextoTienda,
  type Marca,
} from './contexto.js';
export {
  contextoAccesoDeTienda,
  crearContextoAccesoGlobal,
  enAcceso,
  enPlataforma,
  enPublico,
  enTienda,
  type ContextoAcceso,
} from './envoltorios.js';
export { tablaDeTienda, tablaGlobal } from './tablas.js';
export * as schema from './schema.js';
