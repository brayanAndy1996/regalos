// Spec 005 · T9 · Utilidades de los escenarios ocultos (solo el tester las lee).
// Monta la API real (`apps/api/dist`, compilada por preparar.mjs) con un reloj simulado, la deja escuchando en un
// puerto libre y le habla por HTTP contra el Postgres de pruebas. La base se siembra como admin por SQL (tiendas y
// los seis usuarios del spec); todo lo demás pasa por la API. Datos inventados (Ley 29733).
import { createHash, randomBytes } from 'node:crypto';
import { createRequire } from 'node:module';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { afterAll, beforeAll, beforeEach, expect } from 'vitest';
import * as arnes from '../../../../packages/db/test/arnes/index.js';

const RAIZ = fileURLToPath(new URL('../../../../', import.meta.url));
const requerir = createRequire(`${RAIZ}packages/aplicacion/package.json`);
const argon2 = requerir('@node-rs/argon2') as {
  hash(clave: string, opciones: { algorithm: number; memoryCost: number; timeCost: number; parallelism: number }): Promise<string>;
};

// ── Datos inventados del spec ──────────────────────────────────────────

export const PANEL = 'http://localhost:3001';
export const ATAQUE = 'https://ataque.example';
export const CLAVE = 'clave-INVENTADA-123';
export const NUEVA = 'otra-CLAVE-456';
export const CELULAR_INEXISTENTE = '987654399';
export const T1 = '0192f0a0-0000-7000-8000-000000000001';
export const T2 = '0192f0a0-0000-7000-8000-000000000002';
export const INEXISTENTE = '0192f0a0-0000-7000-8000-000000000999';

export type Rol = 'dueno' | 'vendedor' | 'administrador' | 'operador' | 'repartidor';
export interface Persona {
  id: string;
  nombre: string;
  rol: Rol;
  tiendaId: string | null;
  celular: string;
}
export const ANA: Persona = { id: '0192f0a0-0000-7000-8000-000000000101', nombre: 'Ana Inventada', rol: 'dueno', tiendaId: T1, celular: '987654321' };
export const BETO: Persona = { id: '0192f0a0-0000-7000-8000-000000000102', nombre: 'Beto Inventado', rol: 'vendedor', tiendaId: T1, celular: '987654322' };
export const CARLA: Persona = { id: '0192f0a0-0000-7000-8000-000000000103', nombre: 'Carla Inventada', rol: 'dueno', tiendaId: T2, celular: '987654323' };
export const DANTE: Persona = { id: '0192f0a0-0000-7000-8000-000000000104', nombre: 'Dante Inventado', rol: 'administrador', tiendaId: null, celular: '987654324' };
export const ELSA: Persona = { id: '0192f0a0-0000-7000-8000-000000000105', nombre: 'Elsa Inventada', rol: 'operador', tiendaId: null, celular: '987654325' };
export const FITO: Persona = { id: '0192f0a0-0000-7000-8000-000000000106', nombre: 'Fito Inventado', rol: 'repartidor', tiendaId: null, celular: '987654326' };
export const PERSONAS = [ANA, BETO, CARLA, DANTE, ELSA, FITO] as const;

export const MS = { segundo: 1_000, minuto: 60_000, hora: 3_600_000, dia: 86_400_000 } as const;
const INICIO = new Date('2026-12-01T15:00:00.000Z');

// ── Reloj simulado propio (no depende de `@regalos/dominio`) ───────────

export class RelojDePrueba {
  private t = INICIO.getTime();
  ahora(): Date {
    return new Date(this.t);
  }
  avanzar(ms: number): void {
    this.t += ms;
  }
  fijar(fecha: Date): void {
    this.t = fecha.getTime();
  }
}

// ── HTTP ───────────────────────────────────────────────────────────────

export interface Respuesta {
  status: number;
  texto: string;
  json: Record<string, any> | undefined; // eslint-disable-line @typescript-eslint/no-explicit-any
  cookies: string[];
  cabeceras: Headers;
  ms: number;
}

export interface OpcionesPeticion {
  cuerpo?: unknown;
  /** Token de sesión: va en `__Host-sesion`. */
  token?: string | null;
  /** Cabecera `Cookie` tal cual (tiene prioridad sobre `token`). */
  cookie?: string;
  /** `undefined` = el del panel en todo lo que no sea GET; `null` = sin `Origin`. */
  origin?: string | null;
  cabeceras?: Record<string, string>;
  /** Cuerpo en bruto (para JSON roto). */
  crudo?: string;
}

export const COOKIE = '__Host-sesion';

export interface Mundo {
  readonly url: string;
  readonly reloj: RelojDePrueba;
  readonly logs: string[];
  pedir(metodo: 'GET' | 'POST', ruta: string, o?: OpcionesPeticion): Promise<Respuesta>;
  get(ruta: string, token?: string | null, o?: OpcionesPeticion): Promise<Respuesta>;
  post(ruta: string, cuerpo?: unknown, token?: string | null, o?: OpcionesPeticion): Promise<Respuesta>;
  /** Ingresa con la contraseña (sin limpiar los intentos). */
  ingresarSinLimpiar(celular: string, contrasena: string, o?: OpcionesPeticion): Promise<Respuesta>;
  /** Limpia los intentos y devuelve el token de la sesión nueva (falla si no entra). */
  sesion(p: Persona, contrasena?: string): Promise<string>;
  limpiarIntentos(): Promise<void>;
  sql<T = Record<string, any>>(texto: string, params?: unknown[]): Promise<T[]>; // eslint-disable-line @typescript-eslint/no-explicit-any
  instantanea(): Promise<string>;
  sesionesDe(id: string): Promise<number>;
  reiniciar(): Promise<void>;
}

export function tokenDe(r: Respuesta): string | null {
  for (const c of r.cookies) {
    if (!c.startsWith(`${COOKIE}=`)) continue;
    const valor = c.slice(COOKIE.length + 1).split(';')[0] ?? '';
    return valor === '' ? null : valor;
  }
  return null;
}

export function codigoDe(r: Respuesta): string | undefined {
  const c = r.json?.code;
  return typeof c === 'string' ? c : undefined;
}

export function sha256(texto: string): Buffer {
  return createHash('sha256').update(texto).digest();
}

export function aleatorio(): string {
  return randomBytes(32).toString('base64url');
}

export const enlaceAToken = (enlace: string): string => enlace.slice(enlace.indexOf('#') + 1);

/** Todas las rutas no públicas, con el usuario `objetivo` donde la ruta lleva identificador. */
export function privadas(objetivo: string): { nombre: string; metodo: 'GET' | 'POST'; ruta: string; cuerpo?: unknown }[] {
  const u = `/api/acceso/usuarios/${objetivo}`;
  return [
    { nombre: 'sesion', metodo: 'GET', ruta: '/api/acceso/sesion' },
    { nombre: 'salir', metodo: 'POST', ruta: '/api/acceso/salir' },
    { nombre: 'cambiarContrasena', metodo: 'POST', ruta: '/api/acceso/contrasena', cuerpo: { actual: CLAVE, nueva: NUEVA } },
    { nombre: 'cerrarOtrasSesiones', metodo: 'POST', ruta: '/api/acceso/sesiones/cerrar-otras' },
    { nombre: 'usuarios.listar', metodo: 'GET', ruta: '/api/acceso/usuarios' },
    { nombre: 'usuarios.obtener', metodo: 'GET', ruta: u },
    {
      nombre: 'usuarios.crear',
      metodo: 'POST',
      ruta: '/api/acceso/usuarios',
      cuerpo: { nombre: 'Gael Inventado', celular: '987654377', rol: 'vendedor' },
    },
    { nombre: 'usuarios.suspender', metodo: 'POST', ruta: `${u}/suspender` },
    { nombre: 'usuarios.reactivar', metodo: 'POST', ruta: `${u}/reactivar` },
    { nombre: 'usuarios.eliminar', metodo: 'POST', ruta: `${u}/eliminar` },
    { nombre: 'usuarios.generarEnlace', metodo: 'POST', ruta: `${u}/enlace` },
    { nombre: 'usuarios.cerrarSesiones', metodo: 'POST', ruta: `${u}/cerrar-sesiones` },
  ];
}

/** 401 `NO_AUTENTICADO` con la cookie borrada: la respuesta de toda sesión que no sirve. */
export function esNoAutenticado(r: Respuesta, contexto = ''): void {
  expect(r.status, `${contexto}: se esperaba 401 y fue ${r.status} ${r.texto}`).toBe(401);
  expect(codigoDe(r), contexto).toBe('NO_AUTENTICADO');
  const borra = r.cookies.find((c) => c.startsWith(`${COOKIE}=`));
  expect(borra, `${contexto}: la respuesta debe borrar la cookie`).toBeDefined();
  expect(borra, contexto).toMatch(/Max-Age=0/i);
}

export function sinCookie(r: Respuesta, contexto = ''): void {
  expect(r.cookies.filter((c) => c.startsWith(`${COOKIE}=`)), `${contexto}: no debe fijar cookie`).toEqual([]);
}

// ── Montaje ────────────────────────────────────────────────────────────

interface AppNest {
  listen(puerto: number, host: string): Promise<unknown>;
  getHttpServer(): { address(): { port: number } | string | null };
  close(): Promise<void>;
}

let hashClave: string | undefined;

async function admin<T>(fn: (c: Awaited<ReturnType<typeof arnes.conectarComo>>) => Promise<T>): Promise<T> {
  const u = arnes.configPruebas();
  arnes.comprobarDestino('escenarios ocultos de 005', u.entorno, u.admin, 'admin');
  return arnes.conCliente('admin', async (c) => {
    await arnes.comprobarConexion('escenarios ocultos de 005', c, 'admin');
    return fn(c);
  });
}

/**
 * Prepara la base y la API para un archivo de escenarios. Devuelve el mundo; `reiniciar()` (se llama antes de cada
 * prueba) vacía las tablas del acceso, siembra T1, T2 y los seis usuarios con `CLAVE` y vuelve el reloj al inicio.
 * Sin Postgres el escenario falla (no se omite): un oculto omitido pasaría la verificación en silencio.
 */
export function usarMundo(): Mundo {
  const reloj = new RelojDePrueba();
  const logs: string[] = [];
  let app: AppNest | undefined;
  let url = '';

  const mundo: Mundo = {
    get url() {
      return url;
    },
    reloj,
    logs,

    async pedir(metodo, ruta, o = {}) {
      const cabeceras: Record<string, string> = { ...(o.cabeceras ?? {}) };
      const origin = o.origin === undefined ? (metodo === 'GET' ? null : PANEL) : o.origin;
      if (origin !== null) cabeceras.origin = origin;
      if (o.cookie !== undefined) cabeceras.cookie = o.cookie;
      else if (o.token) cabeceras.cookie = `${COOKIE}=${o.token}`;
      let cuerpo: string | undefined;
      if (o.crudo !== undefined) {
        cuerpo = o.crudo;
        cabeceras['content-type'] = 'application/json';
      } else if (o.cuerpo !== undefined) {
        cuerpo = JSON.stringify(o.cuerpo);
        cabeceras['content-type'] = 'application/json';
      }
      const t0 = performance.now();
      const res = await fetch(`${url}${ruta}`, { method: metodo, headers: cabeceras, body: cuerpo, redirect: 'manual' });
      const texto = await res.text();
      const ms = performance.now() - t0;
      let json: Record<string, any> | undefined; // eslint-disable-line @typescript-eslint/no-explicit-any
      try {
        const leido: unknown = JSON.parse(texto);
        json = typeof leido === 'object' && leido !== null ? (leido as Record<string, any>) : undefined; // eslint-disable-line @typescript-eslint/no-explicit-any
      } catch {
        json = undefined;
      }
      return { status: res.status, texto, json, cookies: res.headers.getSetCookie(), cabeceras: res.headers, ms };
    },

    get: (ruta, token, o = {}) => mundo.pedir('GET', ruta, { ...o, token }),
    post: (ruta, cuerpo, token, o = {}) => mundo.pedir('POST', ruta, { ...o, cuerpo, token }),

    ingresarSinLimpiar: (celular, contrasena, o = {}) =>
      mundo.pedir('POST', '/api/acceso/ingresar', { ...o, cuerpo: { celular, contrasena } }),

    async sesion(p, contrasena = CLAVE) {
      await mundo.limpiarIntentos();
      const r = await mundo.ingresarSinLimpiar(p.celular, contrasena);
      expect(r.status, `ingresar de ${p.nombre}: ${r.texto}`).toBe(200);
      const token = tokenDe(r);
      expect(token, `ingresar de ${p.nombre} debe fijar la cookie`).not.toBeNull();
      return token as string;
    },

    async limpiarIntentos() {
      await admin((c) => c.query('DELETE FROM public.intentos_ingreso'));
    },

    async sql(texto, params = []) {
      return admin(async (c) => (await c.query(texto, params as unknown[])).rows);
    },

    async instantanea() {
      const filas = await mundo.sql(
        'SELECT to_jsonb(u) AS fila FROM public.usuarios u ORDER BY u.id',
      );
      return JSON.stringify(filas.map((f) => f.fila));
    },

    async sesionesDe(id) {
      const f = await mundo.sql<{ n: string }>('SELECT count(*)::text AS n FROM public.sesiones WHERE usuario_id = $1', [id]);
      return Number(f[0]?.n);
    },

    async reiniciar() {
      reloj.fijar(INICIO);
      const ahora = reloj.ahora();
      await admin(async (c) => {
        await c.query('BEGIN');
        try {
          await c.query(
            'TRUNCATE public.sesiones, public.intentos_ingreso, public.enlaces_acceso, public.usuarios, public.tiendas CASCADE',
          );
          for (const [id, nombre] of [
            [T1, 'Florería Rosa'],
            [T2, 'Peluches Amor'],
          ] as const) {
            await c.query('INSERT INTO public.tiendas (id, nombre, estado, creada_en) VALUES ($1, $2, $3, $4)', [id, nombre, 'activa', ahora]);
          }
          for (const p of PERSONAS) {
            await c.query(
              `INSERT INTO public.usuarios (id, tienda_id, rol, nombre, celular, hash_contrasena, estado, creado_en, actualizado_en)
               VALUES ($1, $2, $3, $4, $5, $6, 'activo', $7, $7)`,
              [p.id, p.tiendaId, p.rol, p.nombre, `+51${p.celular}`, hashClave, ahora],
            );
          }
          await c.query('COMMIT');
        } catch (e) {
          await c.query('ROLLBACK');
          throw e;
        }
      });
    },
  };

  beforeAll(async () => {
    const u = arnes.configPruebas();
    await arnes.comprobarMigraciones(u.admin);
    hashClave = await argon2.hash(CLAVE, { algorithm: 2, memoryCost: 19456, timeCost: 2, parallelism: 1 });

    const cfg = (await import(pathToFileURL(`${RAIZ}packages/config/dist/index.js`).href)) as {
      cargarConfig(esquema: unknown, fuente: Record<string, string>): unknown;
      esquemaApi: unknown;
      crearLogger(o: { servicio: 'api'; destino: { write(linea: string): void } }): unknown;
    };
    const { crearApp } = (await import(pathToFileURL(`${RAIZ}apps/api/dist/app.js`).href)) as {
      crearApp(o: { config: unknown; reloj: unknown; log: unknown }): Promise<AppNest>;
    };
    const config = cfg.cargarConfig(cfg.esquemaApi, {
      ENTORNO: 'desarrollo',
      DATABASE_URL: u.app,
      PANEL_URL: PANEL,
      PORT: '3000',
    });
    const log = cfg.crearLogger({ servicio: 'api', destino: { write: (l) => void logs.push(l) } });
    app = await crearApp({ config, reloj, log });
    await app.listen(0, '127.0.0.1');
    const dir = app.getHttpServer().address();
    if (dir === null || typeof dir === 'string') throw new Error('la API no escucha en un puerto');
    url = `http://127.0.0.1:${dir.port}`;
  }, 120_000);

  beforeEach(async () => {
    logs.length = 0;
    await mundo.reiniciar();
  });

  afterAll(async () => {
    await app?.close();
    await mundo.sql('TRUNCATE public.sesiones, public.intentos_ingreso, public.enlaces_acceso, public.usuarios, public.tiendas CASCADE').catch(() => undefined);
  });

  return mundo;
}

/** Mediana de una lista de números. */
export function mediana(xs: number[]): number {
  const o = [...xs].sort((a, b) => a - b);
  const m = Math.floor(o.length / 2);
  return o.length % 2 ? (o[m] as number) : ((o[m - 1] as number) + (o[m] as number)) / 2;
}
