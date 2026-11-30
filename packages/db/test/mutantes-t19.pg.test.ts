// Spec 005 · T19 · Lo que los mutantes de db mostraron sin vigilar tras 005: los contextos del acceso (alcance y
// mensaje de error) y la consulta con la que `comprobarConexion` pregunta a la base. Datos inventados (Ley 29733).
import pg from 'pg';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { cerrarDb, comprobarConexion, contextoAccesoDeTienda, crearContextoAccesoGlobal, crearContextoTienda } from '../src/index.js';
import { ErrorContexto, alcanceDe, comprobarPlataforma, tiendaDe } from '../src/contexto.js';
import { T1, hayBase } from './arnes/index.js';

const conBase = await hayBase();

afterEach(() => {
  vi.restoreAllMocks();
});

describe('alcanceDe', () => {
  it('el global no lleva tienda', () => {
    expect(alcanceDe(crearContextoAccesoGlobal())).toEqual({ alcance: 'global', tiendaId: null });
  });

  it('el de tienda lleva la tienda del contexto de tienda', () => {
    expect(alcanceDe(contextoAccesoDeTienda(crearContextoTienda(T1.id)))).toEqual({ alcance: 'tienda', tiendaId: T1.id });
  });

  it.each([
    ['un objeto con la misma forma, sin pasar por el constructor', { alcance: 'global' }],
    ['uno de tienda forjado', { alcance: 'tienda', tiendaId: T1.id }],
    ['null', null],
    ['undefined', undefined],
    ['un texto', 'global'],
    ['un número', 1],
  ])('%s → ErrorContexto con el mensaje fijo y sin repetir la entrada', (_nombre, forjado) => {
    let error: unknown;
    try {
      alcanceDe(forjado as never);
    } catch (e) {
      error = e;
    }
    expect(error).toBeInstanceOf(ErrorContexto);
    expect((error as Error).message).toBe('contexto de acceso inválido');
  });
});

describe('tiendaDe y comprobarPlataforma con lo que no es un objeto', () => {
  it.each([null, undefined, 'texto', 7])('%s → ErrorContexto', (valor) => {
    expect(() => tiendaDe(valor as never)).toThrowError(new ErrorContexto('contexto de tienda inválido'));
    expect(() => comprobarPlataforma(valor as never)).toThrowError(new ErrorContexto('contexto de plataforma inválido'));
  });
});

describe.skipIf(!conBase)('comprobarConexion', () => {
  afterEach(async () => {
    await cerrarDb();
  });

  it('pregunta a la base con «select 1» y responde true', async () => {
    const espia = vi.spyOn(pg.Client.prototype, 'query');
    await expect(comprobarConexion()).resolves.toBe(true);
    expect(espia.mock.calls.map((c) => c[0])).toContain('select 1');
  });
});
