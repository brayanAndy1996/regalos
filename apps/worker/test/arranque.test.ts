// Spec 003 · T5 · Arranque real del worker (CA-1, CA-9, CA-10).
// Se prueba `dist/main.js`, compilado en el beforeAll. pg-boss se simula con
// `node --import test/fixtures/boss-simulado.mjs` para no depender de Postgres.
// Datos inventados (Ley 29733): celular 987654321.
import { fileURLToPath } from 'node:url';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { carpetaTemporal, compilar, ejecutar, esperarSalida, lanzar, lineas, soloJson } from './proceso.js';

const RAIZ = fileURLToPath(new URL('..', import.meta.url));
const MAIN = `${RAIZ}dist/main.js`;
const TSC = `${RAIZ}node_modules/typescript/bin/tsc`;
const BOSS_SIMULADO = `${RAIZ}test/fixtures/boss-simulado.mjs`;
const ERROR_NO_CONTROLADO = `${RAIZ}test/fixtures/error-no-controlado.mjs`;

const CELULAR = '987654321';
const TRABAJO_ID = '0b9e6a52-4f1c-4d7a-9b3e-2c8f5a1d7e64'; // el mismo que entrega boss-simulado.mjs

let tmp: ReturnType<typeof carpetaTemporal>;

beforeAll(() => {
  compilar([TSC, '-p', 'tsconfig.json'], RAIZ, {});
  tmp = carpetaTemporal();
}, 300_000);

afterAll(() => tmp?.borrar());

describe('worker · config inválida al arrancar', () => {
  it('CA-1: ENTORNO=produccion sin DATABASE_URL ni DATABASE_URL_COLA sale con 1 y una línea config.invalida', async () => {
    const r = await ejecutar([MAIN], { env: { ENTORNO: 'produccion' }, cwd: tmp.ruta, limiteMs: 10_000 });

    expect(r.codigo, `debía salir con 1; salida:\n${r.salida}`).toBe(1);
    const todas = lineas(r.salida);
    expect(todas, `la salida debe ser una sola línea:\n${r.salida}`).toHaveLength(1);
    const linea = todas[0]?.json;
    expect(linea, `la línea no es un objeto JSON:\n${r.salida}`).toBeDefined();
    expect(linea?.evento).toBe('config.invalida');
    // 004: el worker exige también la URL de la cola (regalos_cola, ADR 0019).
    expect(linea?.variables).toEqual(['DATABASE_URL', 'DATABASE_URL_COLA']);
  }, 30_000);
});

describe('worker · eventos por el logger (CA-10)', () => {
  it('emite worker.listo, prueba.eco.procesado, boss.error, worker.cerrando y worker.cerrado con el formato del logger', async () => {
    // Sin ENTORNO ni DATABASE_URL: desarrollo, con la base por defecto (pg-boss simulado no se conecta).
    const worker = lanzar(['--import', BOSS_SIMULADO, MAIN], { env: {}, cwd: tmp.ruta, limiteMs: 30_000 });
    await esperarSalida(worker, (s) => s.includes('boss.error'), 15_000);
    const r = await worker.detener('SIGTERM');

    expect(r.codigo, `debía cerrar con 0 tras SIGTERM; salida:\n${r.salida}`).toBe(0);
    expect(r.salida).not.toContain(CELULAR);
    const objetos = soloJson(r.salida);

    for (const o of objetos) {
      expect(o, `línea sin el formato del logger: ${JSON.stringify(o)}`).toEqual(
        expect.objectContaining({
          nivel: expect.any(String),
          hora: expect.anything(),
          servicio: expect.any(String),
          evento: expect.any(String),
        }),
      );
    }

    const eventos = objetos.map((o) => o.evento);
    const esperados = ['worker.listo', 'prueba.eco.procesado', 'boss.error', 'worker.cerrando', 'worker.cerrado'];
    expect(eventos.filter((e) => esperados.includes(String(e)))).toEqual(esperados);

    expect(objetos.find((o) => o.evento === 'prueba.eco.procesado')).toEqual(
      expect.objectContaining({ trabajoId: TRABAJO_ID }),
    );
    expect(objetos.find((o) => o.evento === 'worker.cerrando')).toEqual(expect.objectContaining({ senal: 'SIGTERM' }));

    const bossError = objetos.find((o) => o.evento === 'boss.error');
    expect(bossError?.error).toEqual({ tipo: 'Error', codigo: '57P01' });
    expect(bossError).not.toHaveProperty('mensaje');
  }, 60_000);
});

describe('worker · errores no controlados del proceso (CA-9)', () => {
  for (const caso of [
    { argumento: '--rechazo', origen: 'unhandledRejection', tipo: 'TypeError' },
    { argumento: '--excepcion', origen: 'uncaughtException', tipo: 'RangeError' },
  ]) {
    it(`CA-9: un ${caso.origen} emite proceso.error_no_controlado con error.tipo y sale con 1`, async () => {
      const r = await ejecutar(
        ['--import', BOSS_SIMULADO, '--import', ERROR_NO_CONTROLADO, MAIN, caso.argumento],
        { env: {}, cwd: tmp.ruta, limiteMs: 20_000 },
      );

      expect(r.codigo, `debía salir con 1; salida:\n${r.salida}`).toBe(1);
      expect(r.salida).not.toContain(CELULAR);
      const objetos = soloJson(r.salida);
      const linea = objetos.find((o) => o.evento === 'proceso.error_no_controlado');
      expect(linea, `falta proceso.error_no_controlado; salida:\n${r.salida}`).toBeDefined();
      expect(linea?.error).toEqual(expect.objectContaining({ tipo: caso.tipo }));
    }, 30_000);
  }
});
