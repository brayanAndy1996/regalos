// Spec 004 · Arnés de pruebas contra Postgres real (plan.md, «Arnés»; ADR 0019).
// Lo usan las pruebas `.pg.test.ts` de packages/db y tests/aislamiento (por ruta relativa).
//
// Uso:
//   const conBase = await hayBase();
//   describe.skipIf(!conBase)('…', () => {
//     beforeAll(prepararBase);
//     afterAll(limpiarBase);
//   });
//
// Sin base alcanzable en `desarrollo` las pruebas quedan omitidas (no en verde); en otro entorno
// (CI 2) la falta de base es un error. Una base alcanzable sin migraciones nunca se omite: falla.
import { comprobarMigraciones, comprobarUsuarios, aplicarNotasPrueba } from './migraciones.js';
import { limpiar, sembrar } from './semilla.js';
import { configPruebas } from './urls.js';
import { conectar } from './clientes.js';

export { conBaseDeDatos, conCliente, conectar, conectarComo } from './clientes.js';
export { aplicarNotasPrueba, comprobarMigraciones, comprobarUsuarios, FaltanMigraciones } from './migraciones.js';
export { INEXISTENTE, NOTA_T1, NOTA_T2, T1, T2, limpiar, sembrar } from './semilla.js';
export {
  BASE_DE_PRUEBAS,
  BaseNoEsDePruebas,
  ENTORNOS_DE_PRUEBA,
  USUARIOS_DE_PRUEBA,
  comprobarConexion,
  comprobarDestino,
} from './guarda.js';
export { configPruebas, urlDe, type ConfigPruebasDb, type Usuario } from './urls.js';

const SIN_SERVIDOR = new Set(['ECONNREFUSED', 'ENOTFOUND', 'EAI_AGAIN', 'ETIMEDOUT', 'EHOSTUNREACH']);

function esSinServidor(e: unknown): boolean {
  if (typeof e !== 'object' || e === null) return false;
  const codigo = (e as { code?: unknown }).code;
  if (typeof codigo === 'string' && SIN_SERVIDOR.has(codigo)) return true;
  return e instanceof Error && /timeout/i.test(e.message);
}

/** `true` si el servidor del admin acepta conexiones. Sin servidor: `false` en desarrollo, error en otro entorno. */
export async function hayBase(): Promise<boolean> {
  const { entorno, admin } = configPruebas();
  try {
    const c = await conectar(admin);
    await c.end();
    return true;
  } catch (e) {
    if (!esSinServidor(e)) throw e;
    if (entorno === 'desarrollo') return false;
    throw new Error(`arnés: no hay Postgres para las pruebas en el entorno ${entorno}`, { cause: e });
  }
}

/** Exige las migraciones reales, aplica `notas_prueba` como migrador y deja solo T1, T2 y sus notas. */
export async function prepararBase(): Promise<void> {
  const u = configPruebas();
  await comprobarMigraciones(u.admin);
  await comprobarUsuarios(u.app, u.admin);
  await aplicarNotasPrueba(u.migrador);
  await limpiar(u.admin);
  await sembrar(u.admin);
}

/** Borra lo sembrado (TRUNCATE como admin); se niega fuera de la base de pruebas (guarda.ts, H-28). */
export async function limpiarBase(): Promise<void> {
  await limpiar(configPruebas().admin);
}
