// Spec 004 · T5 · Utilidades de las pruebas de envoltorios (`*.pg.test.ts`). Datos inventados (Ley 29733).
import { sql, type SQL } from 'drizzle-orm';
import { afterAll, beforeAll, beforeEach } from 'vitest';
import { conCliente, limpiarBase, prepararBase } from './arnes/index.js';
import { ContextoAlterado, cerrarDb, type Tx } from '../src/index.js';

/**
 * Prepara la base con el arnés antes de cada prueba (o una vez) y al final cierra el pool y limpia.
 * Solo limpia si la preparación llegó al final: si faltan migraciones, el único error es ese.
 */
export function usarBase(cuando: 'cada prueba' | 'una vez' = 'cada prueba'): void {
  let preparada = false;
  const preparar = async () => {
    preparada = false;
    await prepararBase();
    preparada = true;
  };
  if (cuando === 'cada prueba') beforeEach(preparar);
  else beforeAll(preparar);
  afterAll(async () => {
    await cerrarDb();
    if (preparada) await limpiarBase();
  });
}

/** El error y su cadena de `cause` (hasta 6 eslabones, sin ciclos). */
export function cadena(e: unknown): unknown[] {
  const vistos: unknown[] = [];
  let actual: unknown = e;
  while (actual !== undefined && actual !== null && !vistos.includes(actual) && vistos.length < 6) {
    vistos.push(actual);
    actual = typeof actual === 'object' ? (actual as { cause?: unknown }).cause : undefined;
  }
  return vistos;
}

/** Primer `code` de texto de la cadena (el SQLSTATE de Postgres viaja en `cause` cuando Drizzle envuelve). */
export function codigoPg(e: unknown): string | undefined {
  for (const x of cadena(e)) {
    const code = typeof x === 'object' && x !== null ? (x as { code?: unknown }).code : undefined;
    if (typeof code === 'string') return code;
  }
  return undefined;
}

/** `true` si el error, o algún eslabón de su cadena, es instancia de `clase`. */
export function hayEnCadena(e: unknown, clase: abstract new (...args: never[]) => unknown): boolean {
  return cadena(e).some((x) => x instanceof clase);
}

/** Mensaje fijo de `ContextoAlterado` cuando la función intenta cambiar el rol o el contexto de la sesión (sin SQL ni valores). */
export const MENSAJE_SESION_ALTERADA = 'el rol o el contexto de la sesión cambiaron dentro del envoltorio';

/**
 * La guarda rechazó la sentencia antes de que llegara a Postgres: el error es `ContextoAlterado` con el mensaje fijo,
 * sin el SQL, sin valores y sin `cause` de Postgres (nada que filtre ids de tienda).
 */
export function esSesionAlterada(e: unknown): boolean {
  return e instanceof ContextoAlterado && e.message === MENSAJE_SESION_ALTERADA && (e as { cause?: unknown }).cause === undefined;
}

/** Corre una promesa que debe fallar y devuelve el error (falla la prueba si se cumple). */
export async function fallo(p: Promise<unknown>): Promise<unknown> {
  try {
    const valor = await p;
    throw new ResultadoInesperado(valor);
  } catch (e) {
    if (e instanceof ResultadoInesperado) throw e;
    return e;
  }
}

class ResultadoInesperado extends Error {
  constructor(valor: unknown) {
    super(`se esperaba un error y se obtuvo: ${JSON.stringify(valor)}`);
  }
}

/** Filas de una consulta hecha con el `tx` del envoltorio. */
export async function filas<F = Record<string, unknown>>(tx: Tx, consulta: SQL): Promise<F[]> {
  const r = await tx.execute(consulta);
  return r.rows as F[];
}

/** Filas afectadas por un UPDATE o DELETE hecho con el `tx` del envoltorio. */
export async function afectadas(tx: Tx, consulta: SQL): Promise<number> {
  const r = await tx.execute(consulta);
  return r.rowCount ?? -1;
}

export interface EstadoSesion {
  usuario: string;
  sesion: string;
  tienda: string | null;
  ambito: string | null;
  pid: number;
}

/** Rol actual, usuario de sesión, `app.tienda_id`, `app.ambito` y pid del backend, vistos desde dentro del `tx`. */
export async function estado(tx: Tx): Promise<EstadoSesion> {
  const [f] = await filas<EstadoSesion>(
    tx,
    sql`SELECT current_user::text AS usuario, session_user::text AS sesion,
               current_setting('app.tienda_id', true) AS tienda, current_setting('app.ambito', true) AS ambito,
               pg_backend_pid() AS pid`,
  );
  if (!f) throw new Error('estado: sin fila');
  return f;
}

/** Notas de prueba tal como están en la base, leídas como admin (sin RLS). */
export function notasComoAdmin(): Promise<{ id: string; tienda_id: string; texto: string }[]> {
  return conCliente('admin', async (c) => {
    const { rows } = await c.query<{ id: string; tienda_id: string; texto: string }>(
      'SELECT id::text, tienda_id::text, texto FROM public.notas_prueba ORDER BY id',
    );
    return rows;
  });
}

/** Tiendas tal como están en la base, leídas como admin (sin RLS). */
export function tiendasComoAdmin(): Promise<{ id: string; nombre: string; estado: string }[]> {
  return conCliente('admin', async (c) => {
    const { rows } = await c.query<{ id: string; nombre: string; estado: string }>(
      'SELECT id::text, nombre, estado FROM public.tiendas ORDER BY id',
    );
    return rows;
  });
}

/** Tabla `notas_prueba` declarada con `tablaDeTienda` (import perezoso: en el esqueleto lanza «no implementado»). */
export async function tablaNotas() {
  return (await import('./arnes/notas-prueba.js')).notasPrueba;
}

/** Ids inventados para filas nuevas en las pruebas (forma de UUID v7). */
export const NOTA_NUEVA = '0192f0a0-0000-7000-8000-0000000000b1';
export const NOTA_NUEVA_2 = '0192f0a0-0000-7000-8000-0000000000b2';
