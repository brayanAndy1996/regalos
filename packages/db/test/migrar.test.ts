// Spec 003 · T5 · Arranque real de las migraciones (CA-1, CA-10).
// Spec 004 · T5 · Ajustado a los usuarios de ADR 0019: Drizzle como regalos_migrador (DATABASE_URL)
// y pg-boss como regalos_cola (DATABASE_URL_COLA); ambas son obligatorias fuera de desarrollo.
// Se prueba `dist/migrar.js`, compilado en el beforeAll.
// CA-10 necesita Postgres de verdad (aplica las migraciones): corre solo si la base por defecto
// de desarrollo (localhost:5432, CA-3) acepta conexiones; si no, queda como omitida, no en verde.
import { Socket } from 'node:net';
import { fileURLToPath } from 'node:url';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { conCliente } from './arnes/index.js';
import { carpetaTemporal, compilar, ejecutar, lineas, soloJson } from './proceso.js';

const RAIZ = fileURLToPath(new URL('..', import.meta.url));
const MIGRAR = `${RAIZ}dist/migrar.js`;
const TSC = `${RAIZ}node_modules/typescript/bin/tsc`;

function aceptaConexiones(host: string, puerto: number, ms: number): Promise<boolean> {
  return new Promise((resolver) => {
    const s = new Socket();
    const fin = (ok: boolean) => {
      s.destroy();
      resolver(ok);
    };
    s.setTimeout(ms, () => fin(false));
    s.once('error', () => fin(false));
    s.connect(puerto, host, () => fin(true));
  });
}

const hayPostgres = await aceptaConexiones('127.0.0.1', 5432, 1_000);

let tmp: ReturnType<typeof carpetaTemporal>;

beforeAll(() => {
  compilar([TSC, '-p', 'tsconfig.json'], RAIZ, {});
  tmp = carpetaTemporal();
}, 300_000);

afterAll(() => tmp?.borrar());

describe('migraciones · config inválida al arrancar', () => {
  async function configInvalida(env: Record<string, string>): Promise<Record<string, unknown> | undefined> {
    const r = await ejecutar([MIGRAR], { env, cwd: tmp.ruta, limiteMs: 15_000 });
    expect(r.codigo, `debía salir con 1; salida:\n${r.salida}`).toBe(1);
    const todas = lineas(r.salida);
    expect(todas, `la salida debe ser una sola línea:\n${r.salida}`).toHaveLength(1);
    const linea = todas[0]?.json;
    expect(linea, `la línea no es un objeto JSON:\n${r.salida}`).toBeDefined();
    expect(linea?.evento).toBe('config.invalida');
    return linea;
  }

  it('CA-1: ENTORNO=produccion sin URLs sale con 1 y una línea config.invalida con las dos variables', async () => {
    const linea = await configInvalida({ ENTORNO: 'produccion' });
    expect(linea?.variables).toEqual(['DATABASE_URL', 'DATABASE_URL_COLA']);
  }, 30_000);

  it('004: ENTORNO=produccion con DATABASE_URL pero sin DATABASE_URL_COLA nombra solo la de la cola', async () => {
    const linea = await configInvalida({
      ENTORNO: 'produccion',
      DATABASE_URL: 'postgres://regalos_migrador:clave-INVENTADA-1@127.0.0.1:1/regalos',
    });
    expect(linea?.variables).toEqual(['DATABASE_URL_COLA']);
  }, 30_000);
});

describe('migraciones · evento por el logger (CA-10)', () => {
  it.skipIf(!hayPostgres)(
    'emite migraciones.aplicadas con el formato del logger (requiere Postgres en localhost:5432)',
    async () => {
      // Sin ENTORNO ni DATABASE_URL: desarrollo, con la base por defecto de CA-3.
      const r = await ejecutar([MIGRAR], { env: {}, cwd: tmp.ruta, limiteMs: 60_000 });

      expect(r.codigo, `debía salir con 0; salida:\n${r.salida}`).toBe(0);
      const objetos = soloJson(r.salida);
      expect(objetos).toContainEqual(
        expect.objectContaining({
          nivel: expect.any(String),
          hora: expect.anything(),
          servicio: expect.any(String),
          evento: 'migraciones.aplicadas',
        }),
      );
    },
    90_000,
  );

  it.skipIf(!hayPostgres)(
    '004: deja `tiendas` a nombre de regalos_migrador, la vista a nombre de regalos_vistas y las tablas de pg-boss a nombre de regalos_cola',
    async () => {
      // Sin ENTORNO ni URLs: los valores locales por usuario de ADR 0019 (migrador y cola).
      const r = await ejecutar([MIGRAR], { env: {}, cwd: tmp.ruta, limiteMs: 60_000 });
      expect(r.codigo, `debía salir con 0; salida:\n${r.salida}`).toBe(0);

      const duenos = await conCliente('admin', async (c) => {
        const { rows } = await c.query<{ objeto: string; dueno: string | null }>(
          `SELECT o.objeto, pg_get_userbyid(cl.relowner)::text AS dueno
             FROM unnest(ARRAY['public.tiendas', 'publico.tiendas_activas', 'pgboss.job', 'pgboss.queue']) AS o(objeto)
             LEFT JOIN pg_class cl ON cl.oid = to_regclass(o.objeto)
            ORDER BY o.objeto`,
        );
        return rows;
      });
      expect(duenos).toEqual([
        { objeto: 'pgboss.job', dueno: 'regalos_cola' },
        { objeto: 'pgboss.queue', dueno: 'regalos_cola' },
        { objeto: 'public.tiendas', dueno: 'regalos_migrador' },
        { objeto: 'publico.tiendas_activas', dueno: 'regalos_vistas' },
      ]);
    },
    90_000,
  );

  it.skipIf(!hayPostgres)(
    '004: correrlas dos veces no falla (idempotente)',
    async () => {
      for (let i = 0; i < 2; i++) {
        const r = await ejecutar([MIGRAR], { env: {}, cwd: tmp.ruta, limiteMs: 60_000 });
        expect(r.codigo, `corrida ${i + 1}; salida:\n${r.salida}`).toBe(0);
      }
    },
    120_000,
  );
});
