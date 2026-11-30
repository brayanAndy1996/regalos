// Spec 003 · T5 · Arranque real de la api (CA-1, CA-2, CA-3 puerto, CA-8, CA-9).
// Se prueba `dist/main.js` (lo que corre en producción), compilado en el beforeAll.
// El módulo de prueba que lanza se inyecta con `node --import test/fixtures/modulo-que-lanza.mjs`.
// Datos inventados (Ley 29733): celular 987654321, clave clave-INVENTADA-123.
import { fileURLToPath } from 'node:url';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import {
  carpetaTemporal,
  compilar,
  ejecutar,
  esperarHttp,
  esperarSalida,
  lanzar,
  lineas,
  puertoLibre,
  soloJson,
  type Resultado,
} from './proceso.js';

const RAIZ = fileURLToPath(new URL('..', import.meta.url));
const MAIN = `${RAIZ}dist/main.js`;
const FIXTURE = `${RAIZ}test/fixtures/modulo-que-lanza.mjs`;
const NEST_CLI = `${RAIZ}node_modules/@nestjs/cli/bin/nest.js`;

const CELULAR = '987654321';
const CLAVE = 'clave-INVENTADA-123';

const LIMITE_SALIDA_MS = 10_000;

let tmp: ReturnType<typeof carpetaTemporal>;

beforeAll(() => {
  compilar([NEST_CLI, 'build'], RAIZ, {});
  // cwd vacío: ningún `.env` local puede influir (CA-3 «sin .env»).
  tmp = carpetaTemporal();
}, 300_000);

afterAll(() => tmp?.borrar());

function lineaUnicaJson(salida: string): Record<string, unknown> {
  const todas = lineas(salida);
  expect(todas, `la salida debe ser una sola línea:\n${salida}`).toHaveLength(1);
  const [unica] = todas;
  expect(unica?.json, `la línea no es un objeto JSON:\n${salida}`).toBeDefined();
  return unica?.json as Record<string, unknown>;
}

describe('api · config inválida al arrancar', () => {
  it('CA-1: ENTORNO=produccion sin DATABASE_URL sale con 1 y una línea config.invalida', async () => {
    // Desde 005 `PANEL_URL` también es obligatoria en producción: se da válida para que la única faltante sea `DATABASE_URL`.
    const r = await ejecutar([MAIN], {
      env: { ENTORNO: 'produccion', PANEL_URL: 'https://panel.example.com' },
      cwd: tmp.ruta,
      limiteMs: LIMITE_SALIDA_MS,
    });

    expect(r.codigo, `debía salir con 1; salida:\n${r.salida}`).toBe(1);
    const linea = lineaUnicaJson(r.salida);
    expect(linea.evento).toBe('config.invalida');
    expect(linea.variables).toEqual(['DATABASE_URL']);
  }, 30_000);

  it('005: ENTORNO=produccion sin DATABASE_URL ni PANEL_URL nombra las dos, en orden alfabético', async () => {
    const r = await ejecutar([MAIN], { env: { ENTORNO: 'produccion' }, cwd: tmp.ruta, limiteMs: LIMITE_SALIDA_MS });

    expect(r.codigo, `debía salir con 1; salida:\n${r.salida}`).toBe(1);
    const linea = lineaUnicaJson(r.salida);
    expect(linea.evento).toBe('config.invalida');
    expect(linea.variables).toEqual(['DATABASE_URL', 'PANEL_URL']);
  }, 30_000);

  it('CA-2: DATABASE_URL y PORT inválidos: sale con 1, variables en orden alfabético y sin filtrar valores', async () => {
    const r = await ejecutar([MAIN], {
      env: { DATABASE_URL: `postgres://u:${CLAVE}@localhost:99999/x`, PORT: 'abc' },
      cwd: tmp.ruta,
      limiteMs: LIMITE_SALIDA_MS,
    });

    expect(r.codigo, `debía salir con 1; salida:\n${r.salida}`).toBe(1);
    const linea = lineaUnicaJson(r.salida);
    expect(linea.evento).toBe('config.invalida');
    expect(linea.variables).toEqual(['DATABASE_URL', 'PORT']);
    expect(r.salida).not.toContain(CLAVE);
    expect(r.salida).not.toContain('postgres://');
    expect(r.salida).not.toContain('abc');
  }, 30_000);
});

describe('api · arranque y logs de Nest', () => {
  it('CA-3: sin .env ni ENTORNO escucha en el puerto 3000', async () => {
    const api = lanzar(['--import', FIXTURE, MAIN], { env: {}, cwd: tmp.ruta, limiteMs: 60_000 });
    try {
      const res = await esperarHttp('http://127.0.0.1:3000/api/prueba/vivo', api, 30_000);
      expect(res.status).toBe(200);
      expect(await res.json()).toEqual({ vivo: true });
    } finally {
      await api.detener();
    }
  }, 60_000);

  it('CA-8: los logs de Nest salen como nest.<nivel> con contexto; un handler que lanza responde 500 sin filtrar el celular', async () => {
    const puerto = await puertoLibre();
    const api = lanzar(['--import', FIXTURE, MAIN], { env: { PORT: String(puerto) }, cwd: tmp.ruta, limiteMs: 60_000 });
    let r: Resultado;
    try {
      await esperarHttp(`http://127.0.0.1:${puerto}/api/prueba/vivo`, api, 30_000);
      const res = await fetch(`http://127.0.0.1:${puerto}/api/prueba/lanza`);
      expect(res.status).toBe(500);
      expect(await res.text()).not.toContain(CELULAR);
      await esperarSalida(api, (s) => s.includes('ExceptionsHandler'), 2_000);
    } finally {
      r = await api.detener();
    }

    expect(r.salida).not.toContain(CELULAR);
    const objetos = soloJson(r.salida);
    expect(objetos).toContainEqual(
      expect.objectContaining({ evento: expect.stringMatching(/^nest\.(log|info)$/), contexto: 'NestApplication' }),
    );
    expect(objetos).toContainEqual(expect.objectContaining({ evento: 'nest.error', contexto: 'ExceptionsHandler' }));
    for (const o of objetos.filter((x) => String(x.evento).startsWith('nest.'))) {
      expect(o, `log de Nest sin contexto: ${JSON.stringify(o)}`).toHaveProperty('contexto');
      expect(String(o.evento)).toMatch(/^nest\.[a-z]+$/);
    }
  }, 60_000);
});

describe('api · errores no controlados del proceso (CA-9)', () => {
  for (const caso of [
    { ruta: 'rechazo', origen: 'unhandledRejection', tipo: 'TypeError' },
    { ruta: 'excepcion', origen: 'uncaughtException', tipo: 'RangeError' },
  ]) {
    it(`CA-9: un ${caso.origen} emite proceso.error_no_controlado con error.tipo y sale con 1`, async () => {
      const puerto = await puertoLibre();
      const api = lanzar(['--import', FIXTURE, MAIN], { env: { PORT: String(puerto) }, cwd: tmp.ruta, limiteMs: 30_000 });
      try {
        await esperarHttp(`http://127.0.0.1:${puerto}/api/prueba/vivo`, api, 30_000);
        const res = await fetch(`http://127.0.0.1:${puerto}/api/prueba/${caso.ruta}`);
        expect(res.status).toBe(200);
      } catch (e) {
        await api.detener('SIGKILL');
        throw e;
      }
      // El proceso debe terminar por su cuenta; si no, el límite lo mata y el código queda en null.
      const r = await api.terminado;

      expect(r.codigo, `debía salir con 1; salida:\n${r.salida}`).toBe(1);
      expect(r.salida).not.toContain(CELULAR);
      const objetos = soloJson(r.salida);
      const linea = objetos.find((o) => o.evento === 'proceso.error_no_controlado');
      expect(linea, `falta proceso.error_no_controlado; salida:\n${r.salida}`).toBeDefined();
      expect(linea?.error).toEqual(expect.objectContaining({ tipo: caso.tipo }));
    }, 90_000);
  }
});
