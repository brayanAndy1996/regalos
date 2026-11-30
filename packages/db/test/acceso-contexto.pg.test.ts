// Spec 005 · T5 · Constructores de `ContextoAcceso` (ADR 0020, «Envoltorio»; plan, Riesgos: entrada hostil).
// No necesitan Postgres, pero van en `test:pg` para que Stryker y la cobertura los vean (vitest.pg.config.ts).
// Datos inventados (Ley 29733): T1, T2 e inexistente del arnés.
import { describe, expect, it } from 'vitest';
import {
  ErrorContexto,
  contextoAccesoDeTienda,
  crearContextoAccesoGlobal,
  crearContextoPlataforma,
  crearContextoTienda,
  type ContextoTienda,
} from '../src/index.js';
import { INEXISTENTE, T1, T2 } from './arnes/index.js';

/** Llama a `crear` y devuelve el error que lanza (`undefined` si no lanza). */
function error(crear: () => unknown): unknown {
  try {
    crear();
  } catch (e) {
    return e;
  }
  return undefined;
}

describe('crearContextoAccesoGlobal', () => {
  it('devuelve un contexto de alcance global, congelado', () => {
    const ctx = crearContextoAccesoGlobal();
    expect(ctx).toEqual({ alcance: 'global' });
    expect(Object.isFrozen(ctx)).toBe(true);
  });

  it('cada llamada da un objeto propio', () => {
    expect(crearContextoAccesoGlobal()).not.toBe(crearContextoAccesoGlobal());
  });
});

describe('contextoAccesoDeTienda', () => {
  it.each([T1.id, T2.id, INEXISTENTE])('toma la tienda %s de un ContextoTienda del guard', (tiendaId) => {
    const ctx = contextoAccesoDeTienda(crearContextoTienda(tiendaId));
    expect(ctx).toEqual({ alcance: 'tienda', tiendaId });
    expect(Object.isFrozen(ctx)).toBe(true);
  });

  it('un ContextoTienda forjado (literal con `as`) → ErrorContexto', () => {
    const forjado = { tiendaId: T1.id } as unknown as ContextoTienda;
    const e = error(() => contextoAccesoDeTienda(forjado));
    expect(e, String(e)).toBeInstanceOf(ErrorContexto);
  });

  it.each([
    ['null', null],
    ['undefined', undefined],
    ['texto', T1.id],
    ['un contexto de plataforma', crearContextoPlataforma('pruebas-db')],
    ['un objeto vacío', {}],
  ])('entrada que no es un ContextoTienda (%s) → ErrorContexto', (_nombre, entrada) => {
    const e = error(() => contextoAccesoDeTienda(entrada as unknown as ContextoTienda));
    expect(e, String(e)).toBeInstanceOf(ErrorContexto);
  });

  it('el error no repite la tienda recibida', () => {
    const e = error(() => contextoAccesoDeTienda({ tiendaId: T1.id } as unknown as ContextoTienda));
    expect(e, String(e)).toBeInstanceOf(ErrorContexto);
    expect((e as Error).message).not.toContain(T1.id);
  });
});
