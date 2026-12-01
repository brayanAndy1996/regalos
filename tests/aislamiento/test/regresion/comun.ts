// Spec 004 · T8 · Utilidades de los escenarios ocultos (solo el tester las lee).
// Importa el código bajo prueba desde `src` y el arnés por ruta relativa, como tests/aislamiento.
import { afterAll, beforeAll, beforeEach, expect } from 'vitest';
import { sql, type SQL } from 'drizzle-orm';
import * as db from '../../../../packages/db/src/index.js';
import * as arnes from '../../../../packages/db/test/arnes/index.js';

export { db, arnes, sql };
export const { T1, T2, NOTA_T1, NOTA_T2, INEXISTENTE } = arnes;

export type Cliente = Awaited<ReturnType<typeof arnes.conectarComo>>;
export type Tx = db.Tx;

export const ROLES_APP = ['app_tienda', 'app_publico', 'app_plataforma', 'app_acceso'] as const;
/** Roles con los que entra o actúa la aplicación (la cola aparte: tiene su esquema). */
export const ROLES_APLICACION = ['regalos_app', ...ROLES_APP] as const;

/**
 * Prepara la base con el arnés. Sin Postgres el escenario falla (no se omite): un oculto omitido
 * pasaría la verificación en silencio. `porPrueba` vuelve a sembrar antes de cada prueba (las que escriben).
 */
export function usarBase(opciones: { porPrueba?: boolean } = {}): void {
  let preparada = false;
  const preparar = async () => {
    await arnes.prepararBase();
    preparada = true;
  };
  if (opciones.porPrueba) beforeEach(preparar);
  else beforeAll(preparar);
  afterAll(async () => {
    await db.cerrarDb();
    // Sin base preparada no hay nada que limpiar (y el error de limpieza taparía el de preparación).
    if (preparada) await arnes.limpiarBase();
  });
}

/** El `code` de Postgres, esté en el error o en su cadena de `cause` (Drizzle envuelve el de pg). */
export function codigoDe(e: unknown): string | undefined {
  let actual: unknown = e;
  for (let i = 0; i < 6 && typeof actual === 'object' && actual !== null; i++) {
    const codigo = (actual as { code?: unknown }).code;
    if (typeof codigo === 'string' && /^[0-9A-Z]{5}$/.test(codigo)) return codigo;
    actual = (actual as { cause?: unknown }).cause;
  }
  return undefined;
}

/** Espera que la promesa falle con ese `code` de Postgres y devuelve el error. */
export async function fallaCon(promesa: Promise<unknown>, codigo: string): Promise<unknown> {
  const resultado = await promesa.then(
    (valor) => ({ ok: true as const, valor }),
    (error: unknown) => ({ ok: false as const, error }),
  );
  expect(resultado.ok, `se esperaba el código ${codigo} y no hubo error`).toBe(false);
  if (resultado.ok) return undefined;
  expect(codigoDe(resultado.error)).toBe(codigo);
  return resultado.error;
}

/** Filas de una consulta de texto dentro de un envoltorio. */
export async function filas<F = Record<string, unknown>>(tx: Tx, consulta: SQL): Promise<F[]> {
  const r = (await tx.execute(consulta)) as unknown as { rows: F[] };
  return r.rows;
}

export const enT1 = <T>(fn: (tx: Tx) => Promise<T>) => db.enTienda(db.crearContextoTienda(T1.id), fn);
export const enT2 = <T>(fn: (tx: Tx) => Promise<T>) => db.enTienda(db.crearContextoTienda(T2.id), fn);

export interface Estado {
  tiendas: { id: string; nombre: string; estado: string }[];
  notas: { id: string; tienda_id: string; texto: string }[];
}

/** Lo que hay de verdad en la base (como admin: no lo frena la RLS). */
export function estadoReal(): Promise<Estado> {
  return arnes.conCliente('admin', async (c) => ({
    tiendas: (await c.query('SELECT id, nombre, estado FROM public.tiendas ORDER BY id')).rows,
    notas: (await c.query('SELECT id, tienda_id, texto FROM public.notas_prueba ORDER BY id')).rows,
  }));
}

export const ESTADO_SEMBRADO: Estado = {
  tiendas: [
    { id: T1.id, nombre: T1.nombre, estado: T1.estado },
    { id: T2.id, nombre: T2.nombre, estado: T2.estado },
  ],
  notas: [
    { id: NOTA_T1.id, tienda_id: T1.id, texto: NOTA_T1.texto },
    { id: NOTA_T2.id, tienda_id: T2.id, texto: NOTA_T2.texto },
  ],
};

/** Lo de T1 (su tienda y su nota) sigue exactamente como se sembró. */
export async function t1Intacta(): Promise<void> {
  const real = await estadoReal();
  expect(real.tiendas.filter((t) => t.id === T1.id)).toEqual([ESTADO_SEMBRADO.tiendas[0]]);
  expect(real.notas.filter((n) => n.tienda_id === T1.id || n.id === NOTA_T1.id)).toEqual([ESTADO_SEMBRADO.notas[0]]);
}

/** Abre una conexión cruda de regalos_app, corre `fn` y la cierra. */
export function comoApp<T>(fn: (c: Cliente) => Promise<T>): Promise<T> {
  return arnes.conCliente('app', fn);
}

/** Corre `fn` como admin dentro de una transacción que siempre se revierte (para probar los detectores). */
export function comoAdminRevertido<T>(fn: (c: Cliente) => Promise<T>): Promise<T> {
  return arnes.conCliente('admin', async (c) => {
    await c.query('BEGIN');
    try {
      return await fn(c);
    } finally {
      await c.query('ROLLBACK');
    }
  });
}

/** Resultado de una sentencia: filas o el `code` con que falló (sin el mensaje: puede traer valores). */
export async function intentar(c: Cliente, texto: string, valores: unknown[] = []): Promise<{ filas?: unknown[]; codigo?: string }> {
  try {
    const r = await c.query(texto, valores);
    return { filas: r.rows };
  } catch (e) {
    return { codigo: codigoDe(e) ?? 'sin-codigo' };
  }
}
