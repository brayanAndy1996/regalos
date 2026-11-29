// Spec 003 · T13 · Mutation testing del adaptador de Nest (CA-8). Logger falso para ver los campos exactos.
import { describe, expect, it } from 'vitest';
import type { Logger } from './logger.js';
import { crearLoggerNest } from './nest.js';

const CELULAR = '987654321';

function loggerFalso() {
  const llamadas: { nivel: string; evento: string; campos: unknown }[] = [];
  const registrar =
    (nivel: string) =>
    (evento: string, campos?: Record<string, unknown>): void => {
      llamadas.push({ nivel, evento, campos });
    };
  const log: Logger = { debug: registrar('debug'), info: registrar('info'), warn: registrar('warn'), error: registrar('error') };
  return { nest: crearLoggerNest(log), llamadas };
}

describe('crearLoggerNest · contexto', () => {
  it('sin parámetros opcionales no agrega la clave `contexto`', () => {
    const { nest, llamadas } = loggerFalso();
    nest.log('mensaje inventado');
    expect(llamadas).toStrictEqual([{ nivel: 'info', evento: 'nest.log', campos: {} }]);
  });

  it.each([
    ['un arreglo', ['PedidosController']],
    ['un texto con dígitos', `Pedidos ${CELULAR}`],
    ['un número', 3000],
  ])('no pasa como contexto %s', (_caso, ultimo) => {
    const { nest, llamadas } = loggerFalso();
    nest.warn('mensaje inventado', ultimo);
    expect(llamadas).toStrictEqual([{ nivel: 'warn', evento: 'nest.warn', campos: {} }]);
  });

  it('pasa un contexto válido', () => {
    const { nest, llamadas } = loggerFalso();
    nest.log('mensaje inventado', 'PedidosController');
    expect(llamadas).toStrictEqual([{ nivel: 'info', evento: 'nest.log', campos: { contexto: 'PedidosController' } }]);
  });
});

describe('crearLoggerNest · Proxy hostil', () => {
  it('un parámetro cuyo prototipo no se puede leer no cuenta como error y no lanza', () => {
    const { nest, llamadas } = loggerFalso();
    const hostil = new Proxy(
      {},
      {
        getPrototypeOf() {
          throw new Error('hostil inventado');
        },
      },
    );
    expect(() => nest.error(hostil)).not.toThrow();
    expect(llamadas).toStrictEqual([{ nivel: 'error', evento: 'nest.error', campos: {} }]);
  });
});
