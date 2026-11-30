// Spec 005 · T6 · Ayudas de las pruebas de los casos de uso del acceso contra Postgres real.
// Datos inventados (Ley 29733): tiendas y usuarios de spec.md, «Criterios de aceptación». Las pruebas se escriben
// desde la spec y el plan; solo importan las firmas de `src/acceso`. El reloj es siempre el simulado.
import { createHash, randomBytes } from 'node:crypto';
import { hash as argon2Hash } from '@node-rs/argon2';
import type { Rol, UsuarioSesion } from '@regalos/contracts';
import { crearContextoPlataforma, crearContextoTienda } from '@regalos/db';
import { relojSimulado, type RelojSimulado } from '@regalos/dominio';
import {
  INEXISTENTE,
  T1,
  T2,
  comprobarConexion,
  comprobarDestino,
  conCliente,
  configPruebas,
  limpiarBase,
  prepararBase,
} from '../../../db/test/arnes/index.js';
import type { ActorAcceso, DepsAcceso, LogAcceso } from '../../src/acceso/index.js';

export { INEXISTENTE, T1, T2 };

export const HORA = 3_600_000;
export const DIA = 24 * HORA;
export const MINUTO = 60_000;

export const PANEL_URL = 'https://panel.regalos.example';
export const CONTRASENA = 'clave-INVENTADA-123';
export const NUEVA = 'otra-CLAVE-456';
export const CELULAR_INEXISTENTE = '987654399';
/** IPs de la red de documentación (RFC 5737): inventadas. */
export const IP_A = '203.0.113.10';
export const IP_B = '203.0.113.11';

/** Inicio del reloj simulado: distinto de la hora real, para notar si el código lee la hora del sistema. */
const INICIO = new Date('2026-12-01T15:00:00.000Z');

export interface UsuarioPrueba {
  readonly clave: string;
  readonly id: string;
  readonly nombre: string;
  /** Normalizado, como lo guarda la base. */
  readonly celular: string;
  readonly rol: Rol;
  readonly tiendaId: string | null;
}

const usuario = (n: number, clave: string, nombre: string, rol: Rol, tiendaId: string | null): UsuarioPrueba => ({
  clave,
  id: `0192f0a0-0000-7000-8000-0000000000b${n}`,
  nombre,
  celular: `+5198765432${n}`,
  rol,
  tiendaId,
});

/** Los seis usuarios de spec.md (contraseña `CONTRASENA`, todos activos), más dos auxiliares. */
export const U = {
  ana: usuario(1, 'ana', 'Ana Inventada', 'dueno', T1.id),
  beto: usuario(2, 'beto', 'Beto Inventado', 'vendedor', T1.id),
  carla: usuario(3, 'carla', 'Carla Inventada', 'dueno', T2.id),
  dante: usuario(4, 'dante', 'Dante Inventado', 'administrador', null),
  elsa: usuario(5, 'elsa', 'Elsa Inventada', 'operador', null),
  fito: usuario(6, 'fito', 'Fito Inventado', 'repartidor', null),
} as const;
export const BASE = [U.ana, U.beto, U.carla, U.dante, U.elsa, U.fito] as const;
/** Segundo administrador (para probar «a uno mismo» y «último administrador»). */
export const HUGO = usuario(7, 'hugo', 'Hugo Inventado', 'administrador', null);
/** Vendedor de T2 (para listar y aislar). */
export const GAEL = usuario(8, 'gael', 'Gael Inventado', 'vendedor', T2.id);

export const usuarioSesion = (u: UsuarioPrueba): UsuarioSesion => ({
  id: u.id,
  nombre: u.nombre,
  rol: u.rol,
  tiendaId: u.tiendaId,
});

// ── Base ───────────────────────────────────────────────────────────────

/** SQL como admin del arnés (superusuario: no lo frena la RLS) solo contra la base de pruebas (H-28). */
export async function sql<T = Record<string, unknown>>(texto: string, valores: unknown[] = []): Promise<T[]> {
  const u = configPruebas();
  comprobarDestino('consulta de prueba del acceso', u.entorno, u.admin, 'admin');
  return conCliente({ url: u.admin }, async (c) => {
    await comprobarConexion('consulta de prueba del acceso', c, 'admin');
    return (await c.query(texto, valores)).rows as T[];
  });
}

export const sha256 = (texto: string): Buffer => createHash('sha256').update(texto).digest();

let baratoMemo: string | undefined;
/** Hash argon2id barato (solo para sembrar; cualquier parámetro válido lo verifica `verificarContrasena`). */
async function hashBarato(): Promise<string> {
  baratoMemo ??= await argon2Hash(CONTRASENA, { memoryCost: 1024, timeCost: 1, parallelism: 1 });
  return baratoMemo;
}

/** Hash con los parámetros de producción (PA-1): para medir tiempos. */
export function hashReal(contrasena: string): Promise<string> {
  return argon2Hash(contrasena, { memoryCost: 19456, timeCost: 2, parallelism: 1 });
}

const TABLAS_ACCESO = `DO $$ BEGIN
  IF to_regclass('public.usuarios') IS NOT NULL THEN
    TRUNCATE public.enlaces_acceso, public.sesiones, public.intentos_ingreso, public.usuarios;
  END IF;
END $$`;

/** Vacía las cuatro tablas del acceso (antes de `limpiarBase`: las tiendas no se pueden truncar con filas que las citan). */
export async function limpiarAcceso(): Promise<void> {
  await sql(TABLAS_ACCESO);
}

export async function prepararAcceso(): Promise<void> {
  await limpiarAcceso();
  await prepararBase();
}

export async function cerrarAcceso(): Promise<void> {
  await sql('DROP FUNCTION IF EXISTS public.t6_falla() CASCADE').catch(() => undefined);
  await limpiarAcceso();
  await limpiarBase();
}

export interface OpcionesUsuario {
  readonly estado?: 'activo' | 'suspendido' | 'eliminado';
  /** `null`: sin contraseña (cuenta por activar). Por defecto, `CONTRASENA` con hash barato. */
  readonly hash?: string | null;
}

export async function agregarUsuario(reloj: RelojSimulado, u: UsuarioPrueba, opciones: OpcionesUsuario = {}): Promise<void> {
  const hash = opciones.hash === undefined ? await hashBarato() : opciones.hash;
  await sql(
    `INSERT INTO public.usuarios (id, tienda_id, rol, nombre, celular, hash_contrasena, estado, creado_en, actualizado_en)
     VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $8)`,
    [u.id, u.tiendaId, u.rol, u.nombre, u.celular, hash, opciones.estado ?? 'activo', reloj.ahora()],
  );
}

/** Estado inicial de cada prueba: T1 y T2 activas, los seis usuarios activos y sin sesiones, intentos ni enlaces. */
export async function reiniciar(reloj: RelojSimulado): Promise<void> {
  await limpiarAcceso();
  await sql("UPDATE public.tiendas SET estado = 'activa'");
  for (const u of BASE) await agregarUsuario(reloj, u);
}

export async function reiniciarIntentos(): Promise<void> {
  await sql('TRUNCATE public.intentos_ingreso');
}

export async function fijarEstadoUsuario(id: string, estado: 'activo' | 'suspendido' | 'eliminado'): Promise<void> {
  await sql('UPDATE public.usuarios SET estado = $2 WHERE id = $1', [id, estado]);
}

export async function fijarEstadoTienda(id: string, estado: 'activa' | 'suspendida'): Promise<void> {
  await sql('UPDATE public.tiendas SET estado = $2 WHERE id = $1', [id, estado]);
}

export async function contar(tabla: 'usuarios' | 'sesiones' | 'enlaces_acceso' | 'intentos_ingreso', donde = 'true', valores: unknown[] = []): Promise<number> {
  const filas = await sql<{ n: string }>(`SELECT count(*)::text AS n FROM public.${tabla} WHERE ${donde}`, valores);
  return Number(filas[0]?.n ?? 0);
}

export const sesionesDe = (id: string): Promise<number> => contar('sesiones', 'usuario_id = $1', [id]);
export const enlacesDe = (id: string): Promise<number> => contar('enlaces_acceso', 'usuario_id = $1', [id]);

export async function filaDeUsuario(id: string): Promise<Record<string, unknown> | undefined> {
  return (await sql('SELECT row_to_json(u)::jsonb AS fila FROM public.usuarios u WHERE id = $1', [id]))[0]?.fila as
    | Record<string, unknown>
    | undefined;
}

export async function hashDeContrasena(id: string): Promise<string | null> {
  const filas = await sql<{ h: string | null }>('SELECT hash_contrasena AS h FROM public.usuarios WHERE id = $1', [id]);
  return filas[0]?.h ?? null;
}

// ── Entorno de cada prueba ─────────────────────────────────────────────

export interface EventoLog {
  readonly nivel: 'info' | 'warn';
  readonly evento: string;
  readonly campos: Record<string, unknown> | undefined;
}

export interface Entorno {
  readonly reloj: RelojSimulado;
  readonly deps: DepsAcceso;
  readonly eventos: EventoLog[];
}

/** Reloj simulado, logger espía y dependencias. Lo primero de cada prueba: antes de tocar la base. */
export function crearEntorno(logExtra?: LogAcceso): Entorno {
  const reloj = relojSimulado(INICIO);
  const eventos: EventoLog[] = [];
  const log: LogAcceso = {
    info(evento, campos) {
      eventos.push({ nivel: 'info', evento, campos: campos as Record<string, unknown> | undefined });
      logExtra?.info(evento, campos);
    },
    warn(evento, campos) {
      eventos.push({ nivel: 'warn', evento, campos: campos as Record<string, unknown> | undefined });
      logExtra?.warn(evento, campos);
    },
  };
  return { reloj, deps: { reloj, log, panelUrl: PANEL_URL }, eventos };
}

// ── Sesiones y actores ─────────────────────────────────────────────────

export interface SesionPrueba {
  readonly token: string;
  readonly sesionId: string;
}

/** Inserta una sesión vigente (30 días sin uso, 90 desde ahora) con un token nuevo; guarda solo su SHA-256. */
export async function abrirSesion(reloj: RelojSimulado, u: UsuarioPrueba): Promise<SesionPrueba> {
  const token = randomBytes(32).toString('base64url');
  const ahora = reloj.ahora();
  const filas = await sql<{ id: string }>(
    `INSERT INTO public.sesiones (usuario_id, token_hash, creada_en, ultimo_uso_en, vence_inactividad_en, vence_en)
     VALUES ($1, $2, $3, $3, $4, $5) RETURNING id`,
    [u.id, sha256(token), ahora, new Date(ahora.getTime() + 30 * DIA), new Date(ahora.getTime() + 90 * DIA)],
  );
  return { token, sesionId: String(filas[0]?.id) };
}

/** El actor que el guard le pasaría a un caso de uso (contexto de tienda para dueño y vendedor, de plataforma para el resto). */
export function actorDe(u: UsuarioPrueba, sesionId: string): ActorAcceso {
  const contexto = u.tiendaId === null ? crearContextoPlataforma('acceso') : crearContextoTienda(u.tiendaId);
  return { usuario: usuarioSesion(u), sesionId, contexto };
}

/** Sesión insertada y su actor, en un paso. */
export async function actorConSesion(reloj: RelojSimulado, u: UsuarioPrueba): Promise<ActorAcceso & SesionPrueba> {
  const s = await abrirSesion(reloj, u);
  return { ...actorDe(u, s.sesionId), ...s };
}

// ── Errores ────────────────────────────────────────────────────────────

export interface ResumenError {
  readonly code: string;
  readonly status: number;
  readonly message: string;
  readonly data: unknown;
}

function esErrorConNombre(e: unknown): e is { code: string; status: number; message: string; data?: unknown } {
  return (
    typeof e === 'object' &&
    e !== null &&
    typeof (e as { code?: unknown }).code === 'string' &&
    typeof (e as { status?: unknown }).status === 'number'
  );
}

/**
 * Espera que la operación falle con un error con nombre de la API y devuelve su resumen. Cualquier otro error
 * (p. ej. `no implementado`) se relanza tal cual: la prueba falla por esa razón, no por una comparación.
 */
export async function errorDe(operacion: Promise<unknown> | (() => Promise<unknown>)): Promise<ResumenError> {
  try {
    await (typeof operacion === 'function' ? operacion() : operacion);
  } catch (e) {
    if (!esErrorConNombre(e)) throw e;
    return { code: e.code, status: e.status, message: e.message, data: e.data };
  }
  throw new Error('se esperaba un error con nombre y la operación terminó bien');
}

/** Como `errorDe` para una función síncrona. */
export function errorSincronoDe(operacion: () => unknown): ResumenError {
  try {
    operacion();
  } catch (e) {
    if (!esErrorConNombre(e)) throw e;
    return { code: e.code, status: e.status, message: e.message, data: e.data };
  }
  throw new Error('se esperaba un error con nombre y la función terminó bien');
}

/** `true` si el error o alguna de sus causas encadenadas dice `texto` (Drizzle envuelve el error de Postgres). */
export function causaContiene(e: unknown, texto: string): boolean {
  for (let actual: unknown = e, i = 0; i < 6 && typeof actual === 'object' && actual !== null; i++) {
    if (String((actual as { message?: unknown }).message ?? '').includes(texto)) return true;
    actual = (actual as { cause?: unknown }).cause;
  }
  return false;
}

export const mediana = (xs: number[]): number => {
  const o = [...xs].sort((a, b) => a - b);
  return o[Math.floor(o.length / 2)] ?? 0;
};

/** Token del enlace `<PANEL_URL>/restablecer#<token>`. */
export function tokenDeEnlace(enlace: string): string {
  const i = enlace.indexOf('#');
  return i < 0 ? '' : enlace.slice(i + 1);
}

/** Cambia el último carácter por otro del alfabeto base64url. */
export function alterar(token: string): string {
  const ultimo = token.at(-1);
  return token.slice(0, -1) + (ultimo === 'A' ? 'B' : 'A');
}

// ── Fallas inducidas (atomicidad) ──────────────────────────────────────

/**
 * Instala un disparador que falla al tocar `tabla` y lo quita siempre al terminar. Sirve para comprobar que dos
 * cambios van en la misma transacción: si uno falla, el otro no puede haber quedado hecho.
 */
export async function conFalla<T>(
  tabla: 'sesiones' | 'usuarios' | 'enlaces_acceso',
  evento: 'DELETE' | 'UPDATE',
  cuando: string | null,
  fn: () => Promise<T>,
): Promise<T> {
  await sql(
    `CREATE OR REPLACE FUNCTION public.t6_falla() RETURNS trigger LANGUAGE plpgsql AS $f$
     BEGIN RAISE EXCEPTION 'falla inducida por la prueba'; END $f$`,
  );
  await sql(
    `CREATE TRIGGER t6_falla BEFORE ${evento} ON public.${tabla} FOR EACH ROW ${cuando ? `WHEN (${cuando})` : ''} EXECUTE FUNCTION public.t6_falla()`,
  );
  try {
    return await fn();
  } finally {
    await sql(`DROP TRIGGER IF EXISTS t6_falla ON public.${tabla}`);
  }
}

// ── Carreras (candado de fila) ─────────────────────────────────────────

const pausa = (ms: number): Promise<void> => new Promise((r) => setTimeout(r, ms));

/** Espera (hasta 20 s) a que alguna consulta esté bloqueada esperando un candado en la base de pruebas. */
export async function esperarBloqueo(): Promise<void> {
  for (let i = 0; i < 400; i++) {
    const [fila] = await sql<{ n: string }>(
      "SELECT count(*)::text AS n FROM pg_stat_activity WHERE wait_event_type = 'Lock' AND datname = current_database()",
    );
    if (Number(fila?.n) > 0) return;
    await pausa(50);
  }
  throw new Error('la operación nunca llegó a esperar un candado de fila');
}

/**
 * Abre una transacción que ejecuta `cambio` (y por eso retiene su candado) sin confirmar, lanza `operacion`, espera a que
 * quede bloqueada en la revalidación y recién entonces confirma. Devuelve lo que pasó con la operación: `{ salida }` o
 * `{ error }`. Sirve para probar lo que ocurre si el usuario cambia mientras corre argon2.
 */
export async function duranteCambio<T>(
  cambio: string,
  valores: unknown[],
  operacion: () => Promise<T>,
): Promise<{ salida?: T; error?: unknown }> {
  const u = configPruebas();
  comprobarDestino('carrera de acceso de 005', u.entorno, u.admin, 'admin');
  return conCliente({ url: u.admin }, async (c) => {
    await comprobarConexion('carrera de acceso de 005', c, 'admin');
    await c.query('BEGIN');
    try {
      await c.query(cambio, valores);
      const corrida = operacion().then(
        (salida) => ({ salida }),
        (error: unknown) => ({ error }),
      );
      await esperarBloqueo();
      await c.query('COMMIT');
      return await corrida;
    } catch (error) {
      await c.query('ROLLBACK').catch(() => undefined);
      throw error;
    }
  });
}
