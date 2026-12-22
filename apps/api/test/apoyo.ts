// Spec 005 · T7 · Apoyo de las pruebas HTTP de la API: app montada con `crearApp`, `fetch` real, base sembrada
// y reloj simulado. Datos inventados (Ley 29733): ningún celular, nombre ni clave es real.
// El arnés de 004 se importa por ruta relativa (plan.md, «Arnés»).
import 'reflect-metadata';
import { createHash } from 'node:crypto';
import type { INestApplication } from '@nestjs/common';
import { crearLogger, type ConfigApi, type Logger } from '@regalos/config';
import { relojSimulado, type Reloj, type RelojSimulado } from '@regalos/dominio';
import {
  comprobarConexion,
  comprobarDestino,
  conCliente,
  configPruebas,
  hayBase,
  prepararBase,
} from '../../../packages/db/test/arnes/index.js';
import { crearApp } from '../src/app.js';

export { hayBase, prepararBase };

// ── Datos inventados (spec 005, «Criterios de aceptación») ─────────────

export const T1 = { id: '0192f0a0-0000-7000-8000-000000000001', nombre: 'Florería Rosa' } as const;
export const T2 = { id: '0192f0a0-0000-7000-8000-000000000002', nombre: 'Peluches Amor' } as const;
export const INEXISTENTE = '0192f0a0-0000-7000-8000-000000000099';

export type RolUsuario = 'dueno' | 'vendedor' | 'administrador' | 'operador' | 'repartidor';

export interface UsuarioDePrueba {
  readonly id: string;
  readonly nombre: string;
  readonly celular: string;
  readonly rol: RolUsuario;
  readonly tiendaId: string | null;
}

export const ANA: UsuarioDePrueba = {
  id: '0192f0a0-0000-7000-8000-000000000101',
  nombre: 'Ana Inventada',
  celular: '+51987654321',
  rol: 'dueno',
  tiendaId: T1.id,
};
export const BETO: UsuarioDePrueba = {
  id: '0192f0a0-0000-7000-8000-000000000102',
  nombre: 'Beto Inventado',
  celular: '+51987654322',
  rol: 'vendedor',
  tiendaId: T1.id,
};
export const CARLA: UsuarioDePrueba = {
  id: '0192f0a0-0000-7000-8000-000000000103',
  nombre: 'Carla Inventada',
  celular: '+51987654323',
  rol: 'dueno',
  tiendaId: T2.id,
};
export const DANTE: UsuarioDePrueba = {
  id: '0192f0a0-0000-7000-8000-000000000104',
  nombre: 'Dante Inventado',
  celular: '+51987654324',
  rol: 'administrador',
  tiendaId: null,
};
export const ELSA: UsuarioDePrueba = {
  id: '0192f0a0-0000-7000-8000-000000000105',
  nombre: 'Elsa Inventada',
  celular: '+51987654325',
  rol: 'operador',
  tiendaId: null,
};
export const FITO: UsuarioDePrueba = {
  id: '0192f0a0-0000-7000-8000-000000000106',
  nombre: 'Fito Inventado',
  celular: '+51987654326',
  rol: 'repartidor',
  tiendaId: null,
};
export const USUARIOS: readonly UsuarioDePrueba[] = [ANA, BETO, CARLA, DANTE, ELSA, FITO];

/** Cómo lo escribe la persona al ingresar (sin normalizar). */
export const celularEscrito = (u: UsuarioDePrueba): string => u.celular.slice(3);

export const CLAVE = 'clave-INVENTADA-123';
export const CLAVE_NUEVA = 'otra-CLAVE-456';
export const CELULAR_INEXISTENTE = '987654399';
export const ORIGEN_ATAQUE = 'https://ataque.example';
export const PANEL_URL = 'http://localhost:3001';
export const NOMBRE_COOKIE = '__Host-sesion';

/**
 * Hash argon2id (m = 19456, t = 2, p = 1) de `CLAVE`, calculado una vez fuera de las pruebas: el arnés no
 * depende de que `hashearContrasena` (T11) funcione para sembrar usuarios.
 */
export const HASH_DE_CLAVE =
  '$argon2id$v=19$m=19456,t=2,p=1$1KC5PwEAQ1+N4M0JhoQxPA$6BZ7ZMIUro8KDXRrfgHjCgO2csDvhilcyYL6V3iD9VA';

// ── Tiempo ─────────────────────────────────────────────────────────────

export const SEGUNDO = 1_000;
export const MINUTO = 60 * SEGUNDO;
export const HORA = 60 * MINUTO;
export const DIA = 24 * HORA;
export const INICIO = new Date('2026-12-01T15:00:00.000Z');

/**
 * Reloj de la app montada: delega en un `relojSimulado` que `reiniciar` reemplaza, para que cada prueba parta
 * de `INICIO` sin volver a montar la app.
 */
export class RelojDePrueba implements Reloj {
  private interno: RelojSimulado | undefined;

  ahora(): Date {
    this.interno ??= relojSimulado(INICIO);
    return this.interno.ahora();
  }

  avanzar(milisegundos: number): void {
    this.interno ??= relojSimulado(INICIO);
    this.interno.avanzar(milisegundos);
  }

  reiniciar(): void {
    this.interno = relojSimulado(INICIO);
  }
}

// ── Base ───────────────────────────────────────────────────────────────

const TABLAS_DE_ACCESO = 'public.sesiones, public.enlaces_acceso, public.intentos_ingreso, public.usuarios';

async function comoAdmin<T>(operacion: string, fn: (c: Parameters<Parameters<typeof conCliente>[1]>[0]) => Promise<T>): Promise<T> {
  const u = configPruebas();
  comprobarDestino(operacion, u.entorno, u.admin, 'admin');
  return conCliente({ url: u.admin }, async (c) => {
    await comprobarConexion(operacion, c, 'admin');
    return fn(c);
  });
}

/** Consulta como superusuario de la base de pruebas (no lo frena la RLS): para sembrar y para mirar lo que quedó. */
export async function consultar<T = Record<string, unknown>>(sql: string, parametros: unknown[] = []): Promise<T[]> {
  return comoAdmin('consultar en las pruebas de la API', async (c) => (await c.query(sql, parametros)).rows as T[]);
}

/**
 * Deja la base como al inicio de cada prueba: T1 y T2 activas, los seis usuarios activos con la contraseña
 * `CLAVE` y ninguna sesión, intento ni enlace.
 */
export async function sembrarAcceso(): Promise<void> {
  await comoAdmin('sembrar el acceso de 005', async (c) => {
    await c.query('BEGIN');
    try {
      await c.query(`TRUNCATE ${TABLAS_DE_ACCESO}, public.notas_prueba, public.tiendas`);
      for (const t of [T1, T2]) {
        await c.query("INSERT INTO public.tiendas (id, nombre, estado, creada_en) VALUES ($1, $2, 'activa', $3)", [
          t.id,
          t.nombre,
          INICIO,
        ]);
      }
      for (const u of USUARIOS) {
        await c.query(
          `INSERT INTO public.usuarios (id, tienda_id, rol, nombre, celular, hash_contrasena, estado, creado_en, actualizado_en)
           VALUES ($1, $2, $3, $4, $5, $6, 'activo', $7, $7)`,
          [u.id, u.tiendaId, u.rol, u.nombre, u.celular, HASH_DE_CLAVE, INICIO],
        );
      }
      await c.query('COMMIT');
    } catch (e) {
      await c.query('ROLLBACK');
      throw e;
    }
  });
}

/** Borra lo sembrado al terminar el archivo. */
export async function limpiarAcceso(): Promise<void> {
  await comoAdmin('limpiar el acceso de 005', async (c) => {
    await c.query(`TRUNCATE ${TABLAS_DE_ACCESO}, public.notas_prueba, public.tiendas`);
  });
}

export const sha256 = (texto: string): Buffer => createHash('sha256').update(texto).digest();

export async function contarSesiones(usuarioId: string): Promise<number> {
  const filas = await consultar<{ n: string }>('SELECT count(*) AS n FROM public.sesiones WHERE usuario_id = $1', [usuarioId]);
  return Number(filas[0]?.n);
}

export async function estadoDe(usuarioId: string): Promise<string | undefined> {
  const filas = await consultar<{ estado: string }>('SELECT estado FROM public.usuarios WHERE id = $1', [usuarioId]);
  return filas[0]?.estado;
}

// ── App montada ────────────────────────────────────────────────────────

export interface AppDePrueba {
  readonly app: INestApplication;
  readonly base: string;
  readonly reloj: RelojDePrueba;
  readonly lineasDeLog: string[];
  cerrar(): Promise<void>;
}

export function configDePrueba(extra: Partial<ConfigApi> = {}): ConfigApi {
  return {
    entorno: 'prueba',
    baseDatosUrl: configPruebas().app,
    puerto: 0,
    panelUrl: PANEL_URL,
    proxyConfiable: [],
    ...extra,
  };
}

/** Monta la app real en un puerto libre de la interfaz local (sin proxy) con un reloj simulado. */
export async function montarApp(
  opciones: { config?: Partial<ConfigApi>; reloj?: RelojDePrueba; crear?: typeof crearApp } = {},
): Promise<AppDePrueba> {
  const reloj = opciones.reloj ?? new RelojDePrueba();
  const lineasDeLog: string[] = [];
  const log: Logger = crearLogger({
    servicio: 'api',
    destino: {
      write(linea: string) {
        lineasDeLog.push(linea);
      },
    },
  });
  const crear = opciones.crear ?? crearApp;
  const app = await crear({ config: configDePrueba(opciones.config), reloj, log });
  await app.listen(0, '127.0.0.1');
  const direccion = app.getHttpServer().address() as { port: number };
  return {
    app,
    base: `http://127.0.0.1:${direccion.port}`,
    reloj,
    lineasDeLog,
    cerrar: () => app.close(),
  };
}

// ── Cliente HTTP ───────────────────────────────────────────────────────

/** Forma (laxa) del JSON de las respuestas, para leerlo en las pruebas sin `any`; un cuerpo que no es JSON da `{}`. */
export interface UsuarioJson {
  id: string;
  nombre: string;
  rol: string;
  tiendaId: string | null;
  celular?: string;
  estado?: string;
  tieneContrasena?: boolean;
}
export interface CuerpoJson {
  code?: string;
  message?: string;
  usuario: UsuarioJson;
  usuarios: UsuarioJson[];
  enlace: string;
}

export interface Respuesta {
  readonly status: number;
  /** Cuerpo ya leído como texto (para buscar texto que no debe estar). */
  readonly texto: string;
  /** Cuerpo como JSON (`{}` si no lo es). */
  readonly json: CuerpoJson;
  readonly cabeceras: Headers;
  readonly cookies: string[];
  /** Descripción para el mensaje de las aserciones: estado y cuerpo. */
  readonly resumen: string;
}

export interface OpcionesPedido {
  /** Valor de la cookie `__Host-sesion` (el token). */
  readonly token?: string;
  /** Cookie cruda: reemplaza a `token`. */
  readonly cookieCruda?: string;
  /** `undefined`: el del panel en los métodos que modifican; `null`: sin cabecera `Origin`. */
  readonly origen?: string | null;
  readonly cuerpo?: unknown;
  readonly cabeceras?: Record<string, string>;
}

/** Peticiones de `pedir` que aún no terminan. */
const enVuelo = new Set<Promise<unknown>>();

/**
 * Espera a que terminen (bien o mal) las peticiones de `pedir` lanzadas hasta ahora. Va en el `beforeEach` y el
 * `afterAll` de las pruebas de ráfagas: si una prueba pasa su tiempo y queda con peticiones en vuelo, el `TRUNCATE`
 * de la limpieza siguiente no se cruza con sus transacciones (H-64: ADV2-12 recibió `40P01`).
 */
export async function esperarPeticionesEnVuelo(): Promise<void> {
  await Promise.allSettled([...enVuelo]);
}

export function pedir(base: string, metodo: string, ruta: string, o: OpcionesPedido = {}): Promise<Respuesta> {
  const promesa = pedirSinRegistro(base, metodo, ruta, o);
  enVuelo.add(promesa);
  const quitar = (): void => {
    enVuelo.delete(promesa);
  };
  promesa.then(quitar, quitar);
  return promesa;
}

async function pedirSinRegistro(base: string, metodo: string, ruta: string, o: OpcionesPedido): Promise<Respuesta> {
  const cabeceras: Record<string, string> = { ...o.cabeceras };
  if (o.cookieCruda !== undefined) cabeceras.cookie = o.cookieCruda;
  else if (o.token !== undefined) cabeceras.cookie = `${NOMBRE_COOKIE}=${o.token}`;
  const modifica = !['GET', 'HEAD', 'OPTIONS'].includes(metodo);
  const origen = o.origen === undefined ? (modifica ? PANEL_URL : null) : o.origen;
  if (origen !== null) cabeceras.origin = origen;
  let cuerpo: string | undefined;
  if (modifica) {
    cabeceras['content-type'] = 'application/json';
    cuerpo = JSON.stringify(o.cuerpo ?? {});
  }
  const r = await fetch(`${base}/api${ruta}`, { method: metodo, headers: cabeceras, body: cuerpo, redirect: 'manual' });
  const texto = await r.text();
  let json = {} as CuerpoJson;
  try {
    json = JSON.parse(texto) as CuerpoJson;
  } catch {
    // No es JSON: las pruebas que lo necesitan fallan con `resumen`.
  }
  return {
    status: r.status,
    texto,
    json,
    cabeceras: r.headers,
    cookies: r.headers.getSetCookie(),
    resumen: `HTTP ${r.status} ${metodo} ${ruta} → ${texto.slice(0, 300)}`,
  };
}

/** Atajo de las rutas del contrato `acceso` (prefijo `/acceso`). */
export class Cliente {
  constructor(readonly base: string) {}

  get(ruta: string, o?: OpcionesPedido): Promise<Respuesta> {
    return pedir(this.base, 'GET', `/acceso${ruta}`, o);
  }

  post(ruta: string, o?: OpcionesPedido): Promise<Respuesta> {
    return pedir(this.base, 'POST', `/acceso${ruta}`, o);
  }

  sesion(token?: string): Promise<Respuesta> {
    return this.get('/sesion', token === undefined ? {} : { token });
  }

  listar(token?: string): Promise<Respuesta> {
    return this.get('/usuarios', token === undefined ? {} : { token });
  }

  ingresar(celular: string, contrasena: string, o: OpcionesPedido = {}): Promise<Respuesta> {
    return this.post('/ingresar', { ...o, cuerpo: { celular, contrasena } });
  }

  /** Ingresa con la contraseña correcta y devuelve el token de la cookie; falla con el resumen si no hay cookie. */
  async ingresarYObtenerToken(usuario: UsuarioDePrueba, contrasena = CLAVE): Promise<string> {
    const r = await this.ingresar(celularEscrito(usuario), contrasena);
    return tokenDe(r);
  }

  /** `POST /usuarios/{id}/<accion>` con la sesión de `token`. */
  accionSobre(token: string, id: string, accion: string, o: OpcionesPedido = {}): Promise<Respuesta> {
    return this.post(`/usuarios/${id}/${accion}`, { token, ...o });
  }
}

// ── Cookie ─────────────────────────────────────────────────────────────

const PREFIJO_COOKIE = `${NOMBRE_COOKIE}=`;

/** La línea `Set-Cookie` de `__Host-sesion`, o `undefined`. */
export function cookieDeSesion(r: Respuesta): string | undefined {
  return r.cookies.find((c) => c.startsWith(PREFIJO_COOKIE));
}

/** El valor (token) de la cookie `__Host-sesion` de la respuesta; falla con el resumen si no la hay. */
export function tokenDe(r: Respuesta): string {
  const linea = cookieDeSesion(r);
  if (linea === undefined) throw new Error(`la respuesta no trae la cookie ${NOMBRE_COOKIE}: ${r.resumen}`);
  return linea.slice(PREFIJO_COOKIE.length).split(';')[0] ?? '';
}

/** Atributos de una línea `Set-Cookie`, en minúsculas y sin el valor del nombre. */
export function atributosDe(linea: string): Map<string, string> {
  const atributos = new Map<string, string>();
  for (const parte of linea.split(';').slice(1)) {
    const [nombre = '', ...valor] = parte.trim().split('=');
    atributos.set(nombre.toLowerCase(), valor.join('='));
  }
  return atributos;
}

/** `true` si la respuesta borra la cookie de sesión (`Max-Age=0` o vencida, valor vacío). */
export function borraLaCookie(r: Respuesta): boolean {
  const linea = cookieDeSesion(r);
  if (linea === undefined) return false;
  const a = atributosDe(linea);
  const valor = linea.slice(PREFIJO_COOKIE.length).split(';')[0];
  return valor === '' && (a.get('max-age') === '0' || a.has('expires'));
}

export function codigoDe(r: Respuesta): string | undefined {
  return typeof r.json.code === 'string' ? r.json.code : undefined;
}
