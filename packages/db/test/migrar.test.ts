// Spec 003 · T5 · Arranque real de las migraciones (CA-1, CA-10).
// Se prueba `dist/migrar.js`, compilado en el beforeAll.
// CA-10 necesita Postgres de verdad (aplica las migraciones): corre solo si la base por defecto
// de desarrollo (localhost:5432, CA-3) acepta conexiones; si no, queda como omitida, no en verde.
import { Socket } from 'node:net';
import { fileURLToPath } from 'node:url';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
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
  it('CA-1: ENTORNO=produccion sin DATABASE_URL sale con 1 y una línea config.invalida', async () => {
    const r = await ejecutar([MIGRAR], { env: { ENTORNO: 'produccion' }, cwd: tmp.ruta, limiteMs: 15_000 });

    expect(r.codigo, `debía salir con 1; salida:\n${r.salida}`).toBe(1);
    const todas = lineas(r.salida);
    expect(todas, `la salida debe ser una sola línea:\n${r.salida}`).toHaveLength(1);
    const linea = todas[0]?.json;
    expect(linea, `la línea no es un objeto JSON:\n${r.salida}`).toBeDefined();
    expect(linea?.evento).toBe('config.invalida');
    expect(linea?.variables).toEqual(['DATABASE_URL']);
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
});
