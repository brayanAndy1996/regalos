// Spec 003 · T13 · Mutation testing de serializarError (CA-7; P2, P8). Datos inventados (Ley 29733).
import { describe, expect, it } from 'vitest';
import { serializarError } from './errores.js';

const CELULAR = '987654321';

function conPropiedad(e: Error, nombre: string, descriptor: PropertyDescriptor): Error {
  Object.defineProperty(e, nombre, descriptor);
  return e;
}

describe('serializarError · tipo', () => {
  it('un `constructor` que no es función no aporta el tipo', () => {
    const e = conPropiedad(new Error(CELULAR), 'constructor', { value: { name: 'Inventado' } });
    expect(serializarError(e)).toStrictEqual({ tipo: 'Error' });
  });

  it('un constructor cuyo `name` no es texto no aporta el tipo', () => {
    function Falso(): void {}
    Object.defineProperty(Falso, 'name', { value: ['Inventado'] });
    const e = conPropiedad(new Error(CELULAR), 'constructor', { value: Falso });
    expect(serializarError(e)).toStrictEqual({ tipo: 'Error' });
  });
});

describe('serializarError · codigo', () => {
  it('`code: null` equivale a sin código', () => {
    const e = Object.assign(new Error(CELULAR), { code: null });
    expect(serializarError(e)).toStrictEqual({ tipo: 'Error' });
  });

  it('un `code` que lanza al leerse sale como desconocido', () => {
    const e = conPropiedad(new Error(CELULAR), 'code', {
      get() {
        throw new Error('hostil inventado');
      },
    });
    expect(serializarError(e)).toStrictEqual({ tipo: 'Error', codigo: 'desconocido' });
  });

  it('revisa a lo más 5 errores de la cadena de `cause`', () => {
    const cadena = (largo: number): Error => {
      let actual = Object.assign(new Error(CELULAR), { code: 'ECONNRESET' });
      for (let i = 1; i < largo; i++) actual = new Error(CELULAR, { cause: actual }) as typeof actual;
      return actual;
    };
    expect(serializarError(cadena(5))).toStrictEqual({ tipo: 'Error', codigo: 'ECONNRESET' });
    expect(serializarError(cadena(6))).toStrictEqual({ tipo: 'Error' });
  });
});
