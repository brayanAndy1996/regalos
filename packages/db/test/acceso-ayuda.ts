// Spec 005 · T5 · Apoyo de las pruebas de base del acceso (no es un archivo de prueba).
// Datos inventados (Ley 29733): T1 «Florería Rosa» y T2 «Peluches Amor» del arnés (aquí ambas activas) y los seis
// usuarios de la spec. Se siembra y se vacía como admin de pruebas (mismas guardas H-28 que la semilla del arnés).
import { createHash } from 'node:crypto';
import type { SQL } from 'drizzle-orm';
import { afterAll, beforeEach } from 'vitest';
import { cerrarDb } from '../src/index.js';
import { comprobarConexion, comprobarDestino, conCliente, configPruebas, limpiarBase, prepararBase, T1, T2 } from './arnes/index.js';
import { codigoPg } from './ayuda.js';

export type RolUsuario = 'dueno' | 'vendedor' | 'administrador' | 'operador' | 'repartidor';

export interface UsuarioPrueba {
  readonly id: string;
  readonly tiendaId: string | null;
  readonly rol: RolUsuario;
  readonly nombre: string;
  /** Celular ya normalizado (`+519XXXXXXXX`), como se guarda. */
  readonly celular: string;
}

const id = (n: number) => `0192f0a0-0000-7000-8000-0000000000e${n}`;

/** Ana, Beto, Carla, Dante, Elsa y Fito de la spec (criterios de aceptación). */
export const ANA: UsuarioPrueba = { id: id(1), tiendaId: T1.id, rol: 'dueno', nombre: 'Ana Inventada', celular: '+51987654321' };
export const BETO: UsuarioPrueba = { id: id(2), tiendaId: T1.id, rol: 'vendedor', nombre: 'Beto Inventado', celular: '+51987654322' };
export const CARLA: UsuarioPrueba = { id: id(3), tiendaId: T2.id, rol: 'dueno', nombre: 'Carla Inventada', celular: '+51987654323' };
export const DANTE: UsuarioPrueba = { id: id(4), tiendaId: null, rol: 'administrador', nombre: 'Dante Inventado', celular: '+51987654324' };
export const ELSA: UsuarioPrueba = { id: id(5), tiendaId: null, rol: 'operador', nombre: 'Elsa Inventada', celular: '+51987654325' };
export const FITO: UsuarioPrueba = { id: id(6), tiendaId: null, rol: 'repartidor', nombre: 'Fito Inventado', celular: '+51987654326' };
export const USUARIOS: readonly UsuarioPrueba[] = [ANA, BETO, CARLA, DANTE, ELSA, FITO];

/** Celular válido que no pertenece a nadie (la spec usa `987654399` como inexistente). */
export const CELULAR_LIBRE = '+51987654399';
/** UUID nulo que el envoltorio global fija en `app.tienda_id` (ADR 0020). */
export const TIENDA_NULA = '00000000-0000-0000-0000-000000000000';

/** Hora del `Reloj` simulado con la que se siembra. */
export const AHORA = new Date('2026-03-02T15:00:00.000Z');
export const EN_90_DIAS = new Date(AHORA.getTime() + 90 * 24 * 3_600_000);

/** Hash con la forma de argon2id (m = 19456, t = 2, p = 1) y contenido inventado: la base no lo verifica. */
export const HASH_INVENTADO = '$argon2id$v=19$m=19456,t=2,p=1$c2FsLWludmVudGFkYQ$aGFzaC1pbnZlbnRhZG8tZGUtcHJ1ZWJh';

/** SHA-256 en hexadecimal: la forma en que la base guarda tokens y claves de intentos (ADR 0011). */
export const sha256Hex = (texto: string): string => createHash('sha256').update(texto).digest('hex');

/** Token inventado de una sesión (el real son 32 bytes aleatorios en base64url; la base solo ve su hash). */
export const tokenDeSesion = (u: UsuarioPrueba): string => `token-inventado-sesion-${u.nombre.split(' ')[0]?.toLowerCase()}`;
export const tokenDeEnlace = (u: UsuarioPrueba): string => `token-inventado-enlace-${u.nombre.split(' ')[0]?.toLowerCase()}`;
export const CLAVE_INTENTOS = sha256Hex(`celular:${CELULAR_LIBRE}`);

/** Corre `fn` como admin de pruebas (mismas guardas H-28 que la semilla del arnés). */
export async function comoAdmin<T>(operacion: string, fn: (c: Parameters<Parameters<typeof conCliente>[1]>[0]) => Promise<T>): Promise<T> {
  const { entorno, admin } = configPruebas();
  comprobarDestino(operacion, entorno, admin, 'admin');
  return conCliente({ url: admin }, async (c) => {
    await comprobarConexion(operacion, c, 'admin');
    return fn(c);
  });
}

/** Filas de una consulta hecha como admin (sin RLS). */
export function filasComoAdmin<F = Record<string, unknown>>(consulta: string, parametros: unknown[] = []): Promise<F[]> {
  return comoAdmin('leer como admin', async (c) => (await c.query(consulta, parametros)).rows as F[]);
}

/** Ejecuta una sentencia como admin (sin RLS), p. ej. para preparar un estado de la prueba. */
export async function ejecutarComoAdmin(consulta: string, parametros: unknown[] = []): Promise<void> {
  await comoAdmin('ejecutar como admin', async (c) => {
    await c.query(consulta, parametros);
  });
}

/** Cantidad de filas de una tabla del acceso, vista como admin. */
export async function contar(tabla: 'usuarios' | 'sesiones' | 'intentos_ingreso' | 'enlaces_acceso', donde = 'true'): Promise<number> {
  const [f] = await filasComoAdmin<{ n: number }>(`SELECT count(*)::int AS n FROM public.${tabla} WHERE ${donde}`);
  return f?.n ?? -1;
}

/** Falla con un mensaje claro si falta la migración 0003 (en rojo es la razón esperada de estas pruebas). */
async function exigirTablas(): Promise<void> {
  const [f] = await filasComoAdmin<{ faltan: string[] }>(
    `SELECT coalesce(array_agg(t) FILTER (WHERE to_regclass('public.' || t) IS NULL), '{}') AS faltan
       FROM unnest(ARRAY['usuarios', 'sesiones', 'intentos_ingreso', 'enlaces_acceso']) AS t`,
  );
  if ((f?.faltan.length ?? 0) > 0) {
    throw new Error(`falta la migración 0003_acceso: no existen las tablas ${f?.faltan.join(', ')}`);
  }
}

/** Vacía las cuatro tablas del acceso (antes de `tiendas`, por si algún día llevan clave foránea a ella). */
export async function vaciarAcceso(): Promise<void> {
  await exigirTablas();
  await ejecutarComoAdmin('TRUNCATE public.enlaces_acceso, public.sesiones, public.intentos_ingreso, public.usuarios');
}

/**
 * Siembra, como admin: T2 activa (el arnés la deja suspendida; la spec las quiere activas), los seis usuarios con
 * contraseña, una sesión de Ana, Beto, Carla y Dante, un enlace de Beto y otro de Carla, y un conteo de intentos.
 */
export async function sembrarAcceso(): Promise<void> {
  await comoAdmin('sembrar el acceso', async (c) => {
    await c.query('BEGIN');
    try {
      await c.query('UPDATE public.tiendas SET estado = $1 WHERE id = $2', ['activa', T2.id]);
      for (const u of USUARIOS) {
        await c.query(
          `INSERT INTO public.usuarios (id, tienda_id, rol, nombre, celular, hash_contrasena, estado, creado_en, actualizado_en)
           VALUES ($1, $2, $3, $4, $5, $6, 'activo', $7, $7)`,
          [u.id, u.tiendaId, u.rol, u.nombre, u.celular, HASH_INVENTADO, AHORA],
        );
      }
      for (const u of [ANA, BETO, CARLA, DANTE]) {
        await c.query(
          `INSERT INTO public.sesiones (usuario_id, token_hash, creada_en, ultimo_uso_en, vence_inactividad_en, vence_en)
           VALUES ($1, decode($2, 'hex'), $3, $3, $4, $5)`,
          [u.id, sha256Hex(tokenDeSesion(u)), AHORA, new Date(AHORA.getTime() + 30 * 24 * 3_600_000), EN_90_DIAS],
        );
      }
      for (const [u, tipo] of [[BETO, 'restablecimiento'], [CARLA, 'activacion']] as const) {
        await c.query(
          `INSERT INTO public.enlaces_acceso (usuario_id, token_hash, tipo, creado_en, vence_en)
           VALUES ($1, decode($2, 'hex'), $3, $4, $5)`,
          [u.id, sha256Hex(tokenDeEnlace(u)), tipo, AHORA, new Date(AHORA.getTime() + 24 * 3_600_000)],
        );
      }
      await c.query(
        `INSERT INTO public.intentos_ingreso (clave, fallos, ventana_desde) VALUES (decode($1, 'hex'), 3, $2)`,
        [CLAVE_INTENTOS, AHORA],
      );
      await c.query('COMMIT');
    } catch (e) {
      await c.query('ROLLBACK');
      throw e;
    }
  });
}

/**
 * Como `usarBase` de 004 pero con las tablas del acceso: antes de cada prueba las vacía, prepara el arnés (T1, T2)
 * y, con `sembrar`, deja a los seis usuarios. Si falta la migración 0003, falla con ese motivo (no con el arnés).
 */
export function usarBaseAcceso(opciones: { sembrar: boolean } = { sembrar: true }): void {
  let preparada = false;
  beforeEach(async () => {
    preparada = false;
    await vaciarAcceso();
    await prepararBase();
    preparada = true;
    if (opciones.sembrar) await sembrarAcceso();
  });
  afterAll(async () => {
    await cerrarDb();
    await vaciarAcceso().catch(() => undefined);
    if (preparada) await limpiarBase();
  });
}

/** Resultado de una operación que debe fallar con un SQLSTATE: el código (o el mensaje si no es de Postgres). */
export async function sqlstateDe(operacion: Promise<unknown>): Promise<string> {
  let error: unknown;
  try {
    await operacion;
  } catch (e) {
    error = e;
  }
  if (error === undefined) return 'sin error';
  return codigoPg(error) ?? `sin SQLSTATE: ${error instanceof Error ? error.message : String(error)}`;
}

/** Tipo de una sentencia de Drizzle que se pasa a `tx.execute`. */
export type Sentencia = SQL;
