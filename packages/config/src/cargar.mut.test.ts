// Spec 003 · T13 · Mutation testing de carga, defectos y esquemas (CA-1, CA-2, CA-4; P4). Datos inventados.
import { describe, expect, it } from 'vitest';
import { z } from 'zod';
import { cargarConfig, cargarConfigOSalir, ErrorConfig, type ProcesoSalida } from './cargar.js';
import { aplicarDefectos } from './entorno.js';
import { esquemaApi, esquemaWorker } from './esquemas.js';
import type { Logger } from './log/logger.js';

class FalloInventado extends Error {}

describe('ErrorConfig', () => {
  it('se llama ErrorConfig', () => {
    expect(new ErrorConfig(['PORT']).name).toBe('ErrorConfig');
  });
});

describe('cargarConfig · nombres de variables', () => {
  it('un problema sin variable (raíz del esquema) no agrega nombres', () => {
    const esquema = z.object({ PORT: z.string() }).refine(() => false);
    try {
      cargarConfig(esquema, { PORT: '3000' });
      expect.unreachable();
    } catch (e) {
      expect(e).toBeInstanceOf(ErrorConfig);
      expect((e as ErrorConfig).variables).toStrictEqual([]);
    }
  });
});

describe('cargarConfigOSalir · errores ajenos a la config', () => {
  it('relanza un error que no es ErrorConfig sin registrar ni salir', () => {
    const registros: string[] = [];
    const salidas: number[] = [];
    const log: Logger = {
      debug: (evento) => registros.push(evento),
      info: (evento) => registros.push(evento),
      warn: (evento) => registros.push(evento),
      error: (evento) => registros.push(evento),
    };
    const proceso: ProcesoSalida = {
      exit(codigo: number): never {
        salidas.push(codigo);
        throw new Error(`exit(${codigo})`);
      },
    };
    const esquema = z.preprocess(() => {
      throw new FalloInventado('fallo inventado');
    }, z.object({}));
    expect(() => cargarConfigOSalir(esquema, log, proceso)).toThrow(FalloInventado);
    expect(registros).toEqual([]);
    expect(salidas).toEqual([]);
  });
});

describe('aplicarDefectos · fuente que no es objeto', () => {
  const defectos = { local: { DATABASE_URL: 'postgres://inventado@localhost/regalos' } };

  it.each([
    ['undefined', undefined],
    ['null', null],
    ['una función con propiedades', Object.assign(() => undefined, { ENTORNO: 'produccion', DATABASE_URL: 'x' })],
  ])('con %s usa una fuente vacía', (_caso, fuente) => {
    expect(aplicarDefectos(fuente, ['DATABASE_URL'], defectos)).toStrictEqual({
      ENTORNO: 'desarrollo',
      DATABASE_URL: 'postgres://inventado@localhost/regalos',
    });
  });
});

describe('DATABASE_URL · puerto', () => {
  it.each([
    'postgres://usuario_inventado:clave-INVENTADA@db-inventada/regalos',
    'postgresql://usuario_inventado:clave-INVENTADA@db-inventada:1/regalos',
  ])('acepta %s', (url) => {
    expect(cargarConfig(esquemaWorker, { ENTORNO: 'produccion', DATABASE_URL: url }).baseDatosUrl).toBe(url);
  });

  it('rechaza el puerto 0 y lista solo el nombre', () => {
    try {
      cargarConfig(esquemaApi, { ENTORNO: 'produccion', DATABASE_URL: 'postgres://u:clave-INVENTADA@db:0/regalos' });
      expect.unreachable();
    } catch (e) {
      expect(e).toBeInstanceOf(ErrorConfig);
      expect((e as ErrorConfig).variables).toStrictEqual(['DATABASE_URL']);
    }
  });
});
