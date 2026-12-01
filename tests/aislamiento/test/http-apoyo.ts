// Spec 005 · T8 · Apoyo de las pruebas por HTTP de tests/aislamiento (no es un archivo de prueba).
// Levanta el binario real de la API (`dist/main.js`, lo que corre en producción) contra Postgres real, siembra los
// usuarios inventados de la spec y habla con ella con `fetch`. Datos inventados (Ley 29733).
import { spawn, spawnSync, type ChildProcess } from 'node:child_process';
import { createServer } from 'node:net';
import { fileURLToPath } from 'node:url';
import {
  aplicarNotasPrueba,
  comprobarConexion,
  comprobarDestino,
  comprobarMigraciones,
  comprobarUsuarios,
  conCliente,
  configPruebas,
  sembrar,
  T1,
  T2,
  urlDe,
} from './apoyo.js';
import { contrato } from '../../../packages/contracts/src/index.js';

export { T1, T2 };

// ── Datos de la spec (Criterios de aceptación) ────────────────────────────────────────────────────────────────
export const CLAVE = 'clave-INVENTADA-123';
export const PANEL_URL = 'http://localhost:3001';
export const ATAQUE = 'https://ataque.example';
/** Hash argon2id de `CLAVE` con los parámetros de PA-1 (m = 19456, t = 2, p = 1): evita calcular uno por prueba. */
const HASH_DE_CLAVE = '$argon2id$v=19$m=19456,t=2,p=1$0LnUR5M+k7/5vUh1D+FfjA$I+zUSi2Ws+ti+KZ2Q7x3414zEi0I3zCt/VG58YoCaDs';

export interface UsuarioDePrueba {
  id: string;
  nombre: string;
  rol: 'dueno' | 'vendedor' | 'administrador' | 'operador' | 'repartidor';
  tiendaId: string | null;
  /** Como lo escribe una persona. */
  celular: string;
  /** Normalizado, como lo guarda la base. */
  celularNormalizado: string;
}

function usuario(n: number, nombre: string, rol: UsuarioDePrueba['rol'], tiendaId: string | null, celular: string): UsuarioDePrueba {
  return {
    id: `0192f0a0-0000-7000-8000-0000000000b${n}`,
    nombre,
    rol,
    tiendaId,
    celular,
    celularNormalizado: `+51${celular}`,
  };
}

export const ANA = usuario(1, 'Ana Inventada', 'dueno', T1.id, '987654321');
export const BETO = usuario(2, 'Beto Inventado', 'vendedor', T1.id, '987654322');
export const CARLA = usuario(3, 'Carla Inventada', 'dueno', T2.id, '987654323');
export const DANTE = usuario(4, 'Dante Inventado', 'administrador', null, '987654324');
export const ELSA = usuario(5, 'Elsa Inventada', 'operador', null, '987654325');
export const FITO = usuario(6, 'Fito Inventado', 'repartidor', null, '987654326');
export const TODOS_LOS_USUARIOS = [ANA, BETO, CARLA, DANTE, ELSA, FITO] as const;
/** Id con forma válida que no corresponde a ningún usuario. */
export const USUARIO_INEXISTENTE = '0192f0a0-0000-7000-8000-0000000000ff';

// ── Base: usuarios sembrados como admin ───────────────────────────────────────────────────────────────────────
const TABLAS_DE_ACCESO = 'public.usuarios, public.sesiones, public.intentos_ingreso, public.enlaces_acceso';

async function comoAdmin<T>(operacion: string, fn: (c: import('pg').Client) => Promise<T>): Promise<T> {
  const { entorno, admin } = configPruebas();
  comprobarDestino(operacion, entorno, admin, 'admin');
  return conCliente({ url: admin }, async (c) => {
    await comprobarConexion(operacion, c, 'admin');
    return fn(c);
  });
}

/** Consulta de solo lectura como admin (sin RLS), para mirar el estado real de la base. */
export function comoAdminLeer<T extends Record<string, unknown> = Record<string, unknown>>(sql: string, parametros: unknown[] = []): Promise<T[]> {
  return comoAdmin('leer el estado del acceso', async (c) => (await c.query(sql, parametros)).rows as T[]);
}

/**
 * Exige las migraciones, deja T1 y T2 activas (spec 005: ambas activas) y los seis usuarios con `CLAVE`.
 * Sin la migración 0003 falla con un mensaje que lo dice (la prueba queda en rojo por eso).
 */
export async function prepararAcceso(): Promise<void> {
  const u = configPruebas();
  await comprobarMigraciones(u.admin);
  await comprobarUsuarios(u.app, u.admin);
  await aplicarNotasPrueba(u.migrador);
  await comoAdmin('sembrar los usuarios de 005', async (c) => {
    const { rows } = await c.query<{ existe: string | null }>("SELECT to_regclass('public.usuarios') AS existe");
    if (rows[0]?.existe == null) throw new Error('falta la migración 0003_acceso (T10): no existe la tabla usuarios');
    await c.query('BEGIN');
    try {
      // Una sola sentencia: las tablas se referencian entre sí y con `tiendas`.
      await c.query(`TRUNCATE ${TABLAS_DE_ACCESO}, public.tiendas, public.notas_prueba CASCADE`);
    } catch (e) {
      await c.query('ROLLBACK');
      throw e;
    }
    await c.query('COMMIT');
  });
  await sembrar(u.admin);
  await comoAdmin('sembrar los usuarios de 005', async (c) => {
    await c.query("UPDATE public.tiendas SET estado = 'activa'");
    for (const x of TODOS_LOS_USUARIOS) {
      await c.query(
        `INSERT INTO public.usuarios (id, tienda_id, rol, nombre, celular, hash_contrasena, estado, creado_en, actualizado_en)
         VALUES ($1, $2, $3, $4, $5, $6, 'activo', now(), now())`,
        [x.id, x.tiendaId, x.rol, x.nombre, x.celularNormalizado, HASH_DE_CLAVE],
      );
    }
  });
}

/** Deja la base sin lo sembrado por esta prueba (las demás pruebas de tests/aislamiento parten de cero). */
export async function limpiarAcceso(): Promise<void> {
  await comoAdmin('limpiar los usuarios de 005', async (c) => {
    const { rows } = await c.query<{ existe: string | null }>("SELECT to_regclass('public.usuarios') AS existe");
    if (rows[0]?.existe == null) return; // sin la migración 0003 no hay nada que limpiar
    await c.query(`TRUNCATE ${TABLAS_DE_ACCESO}, public.tiendas, public.notas_prueba CASCADE`);
  });
}

export interface Instantanea {
  usuarios: Record<string, unknown>[];
  sesionesPorUsuario: Record<string, number>;
  enlaces: number;
}

/** Foto del estado de las cuentas: filas de `usuarios`, sesiones por usuario y enlaces. Comparable con `toEqual`. */
export async function instantanea(): Promise<Instantanea> {
  const usuarios = await comoAdminLeer(
    'SELECT id, tienda_id, rol, nombre, celular, hash_contrasena, estado, actualizado_en FROM public.usuarios ORDER BY id',
  );
  const sesiones = await comoAdminLeer<{ usuario_id: string; n: string }>(
    'SELECT usuario_id, count(*)::text AS n FROM public.sesiones GROUP BY usuario_id ORDER BY usuario_id',
  );
  const enlaces = await comoAdminLeer<{ n: string }>('SELECT count(*)::text AS n FROM public.enlaces_acceso');
  return {
    usuarios,
    sesionesPorUsuario: Object.fromEntries(sesiones.map((s) => [s.usuario_id, Number(s.n)])),
    enlaces: Number(enlaces[0]?.n ?? 0),
  };
}

// ── La API como proceso ───────────────────────────────────────────────────────────────────────────────────────
const RAIZ_API = fileURLToPath(new URL('../../../apps/api/', import.meta.url));
const NEST_CLI = `${RAIZ_API}node_modules/@nestjs/cli/bin/nest.js`;
const MAIN = `${RAIZ_API}dist/main.js`;

export interface Api {
  /** Base de las rutas, p. ej. `http://127.0.0.1:41234/api`. */
  base: string;
  salida: () => string;
  detener: () => Promise<void>;
}

function puertoLibre(): Promise<number> {
  return new Promise((resolver, rechazar) => {
    const s = createServer();
    s.once('error', rechazar);
    s.listen(0, '127.0.0.1', () => {
      const dir = s.address();
      const puerto = typeof dir === 'object' && dir !== null ? dir.port : 0;
      s.close(() => resolver(puerto));
    });
  });
}

/** Compila la API (`nest build`) y la lanza como lo hace producción, con `PANEL_URL` y sin proxy de confianza. */
export async function levantarApi(env: Record<string, string> = {}): Promise<Api> {
  const compilacion = spawnSync(process.execPath, [NEST_CLI, 'build'], {
    cwd: RAIZ_API,
    env: {} as NodeJS.ProcessEnv,
    encoding: 'utf8',
    timeout: 600_000,
  });
  if (compilacion.status !== 0) throw new Error(`La compilación de la API falló:\n${compilacion.stdout}\n${compilacion.stderr}`);

  const puerto = await puertoLibre();
  const entorno = { ENTORNO: 'prueba', DATABASE_URL: urlDe('app'), PORT: String(puerto), PANEL_URL, ...env };
  const hijo: ChildProcess = spawn(process.execPath, [MAIN], {
    cwd: RAIZ_API,
    env: entorno as NodeJS.ProcessEnv,
    stdio: ['ignore', 'pipe', 'pipe'],
  });
  let salida = '';
  let vivo = true;
  hijo.stdout?.on('data', (d: Buffer) => (salida += d.toString('utf8')));
  hijo.stderr?.on('data', (d: Buffer) => (salida += d.toString('utf8')));
  const cerrado = new Promise<void>((resolver) =>
    hijo.on('close', () => {
      vivo = false;
      resolver();
    }),
  );
  const api: Api = {
    base: `http://127.0.0.1:${puerto}/api`,
    salida: () => salida,
    detener: async () => {
      if (vivo) hijo.kill('SIGTERM');
      await cerrado;
    },
  };

  // Sin leer el reloj del sistema (regla zona-horaria): se cuentan los intentos.
  const paso = 200;
  for (let esperado = 0; esperado < 40_000 && vivo; esperado += paso) {
    try {
      const r = await fetch(`${api.base}/salud`, { signal: AbortSignal.timeout(1_000) });
      if (r.status === 200) return api;
    } catch {
      // todavía no escucha
    }
    await new Promise((r) => setTimeout(r, paso));
  }
  await api.detener();
  throw new Error(`La API no quedó sana (vivo: ${vivo}).\nSalida:\n${salida}`);
}

// ── Cliente HTTP ──────────────────────────────────────────────────────────────────────────────────────────────
export const COOKIE = '__Host-sesion';

export interface Respuesta {
  estado: number;
  /** Cuerpo JSON ya leído; `undefined` si no hay o no es JSON. */
  cuerpo: unknown;
  texto: string;
  /** Líneas `Set-Cookie` tal cual. */
  cookies: string[];
}

export interface OpcionesPedido {
  /** `__Host-sesion=<token>`; sin él, la petición va sin sesión. */
  cookie?: string;
  /** `Origin`: por defecto el del panel en lo que modifica; `null` lo omite. */
  origin?: string | null;
  cuerpo?: unknown;
  consulta?: Record<string, string>;
}

export async function pedir(api: Api, metodo: string, ruta: string, opciones: OpcionesPedido = {}): Promise<Respuesta> {
  const leer = metodo === 'GET' || metodo === 'HEAD';
  const cabeceras: Record<string, string> = {};
  if (opciones.cookie !== undefined) cabeceras.cookie = opciones.cookie;
  const origin = opciones.origin === undefined ? (leer ? null : PANEL_URL) : opciones.origin;
  if (origin !== null) cabeceras.origin = origin;
  if (!leer) cabeceras['content-type'] = 'application/json';
  const consulta = opciones.consulta ? `?${new URLSearchParams(opciones.consulta).toString()}` : '';
  const res = await fetch(`${api.base}${ruta}${consulta}`, {
    method: metodo,
    headers: cabeceras,
    body: leer ? undefined : JSON.stringify(opciones.cuerpo ?? {}),
    redirect: 'manual',
    signal: AbortSignal.timeout(30_000),
  });
  const texto = await res.text();
  let cuerpo: unknown;
  try {
    cuerpo = texto === '' ? undefined : JSON.parse(texto);
  } catch {
    cuerpo = undefined;
  }
  return { estado: res.status, cuerpo, texto, cookies: res.headers.getSetCookie() };
}

/** Ingresa con `CLAVE` y devuelve `__Host-sesion=<token>`; falla con lo que respondió la API si no fue un 200. */
export async function ingresar(api: Api, quien: UsuarioDePrueba): Promise<string> {
  const r = await pedir(api, 'POST', '/acceso/ingresar', { cuerpo: { celular: quien.celular, contrasena: CLAVE } });
  if (r.estado !== 200) throw new Error(`ingresar(${quien.nombre}) respondió ${r.estado}: ${r.texto}`);
  const linea = r.cookies.find((c) => c.startsWith(`${COOKIE}=`));
  if (!linea) throw new Error(`ingresar(${quien.nombre}) no puso la cookie ${COOKIE}`);
  return linea.split(';')[0] ?? '';
}

// ── Recorrido del contrato ────────────────────────────────────────────────────────────────────────────────────
export interface RutaDelContrato {
  /** `acceso.usuarios.obtener`. */
  nombre: string;
  metodo: string;
  /** Path del contrato, p. ej. `/acceso/usuarios/{id}`. */
  ruta: string;
  acceso: 'publico' | readonly string[] | undefined;
  /** Nombres de los campos de la entrada (vacío si no tiene). */
  campos: string[];
}

interface Procedimiento {
  '~orpc': {
    route: { method?: string; path?: string };
    meta: { acceso?: 'publico' | readonly string[] };
    inputSchema?: { shape?: Record<string, unknown> };
  };
}

function esProcedimiento(valor: unknown): valor is Procedimiento {
  return typeof valor === 'object' && valor !== null && '~orpc' in valor;
}

function recorrer(nodo: unknown, prefijo: string[]): RutaDelContrato[] {
  if (esProcedimiento(nodo)) {
    const def = nodo['~orpc'];
    return [
      {
        nombre: prefijo.join('.'),
        metodo: def.route.method ?? 'POST',
        ruta: def.route.path ?? '',
        acceso: def.meta.acceso,
        campos: Object.keys(def.inputSchema?.shape ?? {}),
      },
    ];
  }
  if (typeof nodo !== 'object' || nodo === null) return [];
  return Object.entries(nodo).flatMap(([clave, hijo]) => recorrer(hijo, [...prefijo, clave]));
}

/** Todas las rutas del contrato (el arnés recorre esta lista, no una escrita a mano). */
export const RUTAS_DEL_CONTRATO: readonly RutaDelContrato[] = recorrer(contrato, []);
