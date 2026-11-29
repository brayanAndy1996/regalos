// Spec 003 · T13 · Mutation testing de la lista cerrada (CA-5, CA-6; P1). Datos inventados (Ley 29733).
import { describe, expect, it } from 'vitest';
import { esContexto, filtrarCampos, normalizarEvento } from './campos.js';

const CELULAR = '987654321';

function aceptado(campo: string, valor: unknown): void {
  const r = filtrarCampos({ [campo]: valor });
  expect(r).toStrictEqual({ permitidos: { [campo]: valor }, descartados: 0 });
}

function rechazado(campo: string, valor: unknown): void {
  const r = filtrarCampos({ [campo]: valor });
  expect(r).toStrictEqual({ permitidos: {}, descartados: 1 });
}

// Un arreglo cuyo `length` miente: `length` es escribible, así que un Proxy puede devolver cualquier cosa.
function conLongitud(elementos: string[], longitud: unknown): string[] {
  return new Proxy(elementos, {
    get: (objetivo, clave, receptor) => (clave === 'length' ? longitud : Reflect.get(objetivo, clave, receptor)),
  });
}

const nombres = (n: number): string[] => Array.from({ length: n }, () => 'DATABASE_URL');

describe('variables · longitud', () => {
  it('acepta un arreglo vacío', () => {
    aceptado('variables', []);
  });

  it('acepta 50 nombres y descarta 51', () => {
    aceptado('variables', nombres(50));
    rechazado('variables', nombres(51));
  });

  it.each([
    ['texto', '1'],
    ['no entera', 1.5],
    ['negativa', -1],
    ['mayor al máximo', 51],
  ])('descarta un arreglo con longitud %s', (_caso, longitud) => {
    rechazado('variables', conLongitud(['DATABASE_URL', 'PORT'], longitud));
  });

  it('descarta un arreglo con huecos o con un getter en un índice', () => {
    const conHueco: string[] = ['DATABASE_URL'];
    conHueco[2] = 'PORT';
    rechazado('variables', conHueco);
    const conGetter: string[] = ['DATABASE_URL'];
    Object.defineProperty(conGetter, 1, { get: () => 'PORT', enumerable: true });
    rechazado('variables', conGetter);
  });

  it('descarta un objeto con forma de arreglo', () => {
    rechazado('variables', { length: 1, 0: 'DATABASE_URL' });
  });
});

describe('senal', () => {
  it.each(['SIGTERM', 'SIGINT', 'SIGHUP', 'SIGQUIT', 'SIGUSR1', 'SIGUSR2'])('acepta %s', (senal) => {
    aceptado('senal', senal);
  });

  it.each(['', 'SIGKILL', `SIG${CELULAR}`])('descarta %j', (senal) => {
    rechazado('senal', senal);
  });
});

describe('filtrarCampos · entradas raras', () => {
  it('null equivale a sin campos', () => {
    expect(filtrarCampos(null as unknown as undefined)).toStrictEqual({ permitidos: {}, descartados: 0 });
  });

  it('un Proxy cuyas claves no se pueden leer cuenta como un descartado y no lanza', () => {
    const hostil = new Proxy(
      {},
      {
        ownKeys() {
          throw new Error('hostil inventado');
        },
      },
    );
    expect(filtrarCampos(hostil)).toStrictEqual({ permitidos: {}, descartados: 1 });
  });
});

describe('normalizarEvento y esContexto · solo textos', () => {
  it('un no-texto que se convierte en un evento válido sale como evento.invalido', () => {
    expect(normalizarEvento(['pedido.creado'])).toBe('evento.invalido');
    expect(normalizarEvento({ toString: () => 'pedido.creado' })).toBe('evento.invalido');
  });

  it('esContexto exige un texto que cumpla el patrón', () => {
    expect(esContexto('PedidosController')).toBe(true);
    expect(esContexto(['PedidosController'])).toBe(false);
    expect(esContexto(`Pedidos ${CELULAR}`)).toBe(false);
    expect(esContexto(undefined)).toBe(false);
  });
});
