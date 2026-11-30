// Spec 004 · T6 · Apoyo común de las pruebas de tests/aislamiento (no es un archivo de prueba).
// El arnés vive en packages/db/test/arnes y se importa por ruta relativa (plan.md, «Arnés»).
export * from '../../../packages/db/test/arnes/index.js';

/** Lo que interesa de un fallo: el `code` de Postgres (en el error o en su `cause`) y el mensaje. */
export interface Fallo {
  codigo: string | undefined;
  mensaje: string;
}

const CODIGO_PG = /^[0-9A-Z]{5}$/;

/** Busca el `code` de Postgres en el error y en su cadena de `cause` (Drizzle envuelve el de `pg`). */
export function codigoPg(e: unknown): string | undefined {
  let actual: unknown = e;
  for (let i = 0; i < 5 && typeof actual === 'object' && actual !== null; i++) {
    const codigo = (actual as { code?: unknown }).code;
    if (typeof codigo === 'string' && CODIGO_PG.test(codigo)) return codigo;
    actual = (actual as { cause?: unknown }).cause;
  }
  return undefined;
}

/**
 * Espera que la operación falle y devuelve su código y mensaje. Si termina con éxito, devuelve
 * `codigo: 'sin error'`, para que la aserción muestre por qué falló (p. ej. «no implementado»).
 */
export async function falloDe(operacion: Promise<unknown> | (() => Promise<unknown>)): Promise<Fallo> {
  try {
    await (typeof operacion === 'function' ? operacion() : operacion);
  } catch (e) {
    return { codigo: codigoPg(e), mensaje: e instanceof Error ? e.message : String(e) };
  }
  return { codigo: 'sin error', mensaje: 'la operación terminó con éxito' };
}
