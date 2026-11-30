// Spec 003 · T13 · Mutation testing de carga, defectos y esquemas (CA-1, CA-2, CA-4; P4). Datos inventados.
import { describe, expect, it } from 'vitest';
import { z } from 'zod';
import { cargarConfig, cargarConfigOSalir, ErrorConfig, type ProcesoSalida } from './cargar.js';
import { aplicarDefectos } from './entorno.js';
import { esquemaApi, esquemaMigraciones, esquemaPruebasDb, esquemaWorker } from './esquemas.js';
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

const URL_COLA_PROD = 'postgres://cola_inventada:clave-cola-INVENTADA@db-inventada/regalos';

describe('DATABASE_URL · puerto', () => {
  it.each([
    'postgres://usuario_inventado:clave-INVENTADA@db-inventada/regalos',
    'postgresql://usuario_inventado:clave-INVENTADA@db-inventada:1/regalos',
  ])('acepta %s', (url) => {
    const config = cargarConfig(esquemaWorker, {
      ENTORNO: 'produccion',
      DATABASE_URL: url,
      DATABASE_URL_COLA: URL_COLA_PROD,
    });
    expect(config.baseDatosUrl).toBe(url);
  });

  it('rechaza el puerto 0 y lista solo el nombre', () => {
    try {
      cargarConfig(esquemaApi, {
        ENTORNO: 'produccion',
        DATABASE_URL: 'postgres://u:clave-INVENTADA@db:0/regalos',
        PANEL_URL: 'https://panel.inventada.example',
      });
      expect.unreachable();
    } catch (e) {
      expect(e).toBeInstanceOf(ErrorConfig);
      expect((e as ErrorConfig).variables).toStrictEqual(['DATABASE_URL']);
    }
  });
});

describe('DATABASE_URL_COLA · protocolo y puerto (worker y migraciones)', () => {
  it.each([
    ['worker', esquemaWorker],
    ['migraciones', esquemaMigraciones],
  ] as const)('%s: acepta puerto implícito y puerto 1; devuelve colaUrl tal cual', (_n, esquema) => {
    for (const cola of [URL_COLA_PROD, 'postgresql://cola_inventada:clave-cola-INVENTADA@db-inventada:1/regalos']) {
      const config = cargarConfig(esquema, {
        ENTORNO: 'produccion',
        DATABASE_URL: 'postgres://u_inventado:clave-INVENTADA@db-inventada/regalos',
        DATABASE_URL_COLA: cola,
      });
      expect(config.colaUrl).toBe(cola);
    }
  });

  it.each([
    ['worker', esquemaWorker],
    ['migraciones', esquemaMigraciones],
  ] as const)('%s: rechaza puerto 0, 99999 y protocolo http, y lista solo el nombre', (_n, esquema) => {
    for (const cola of [
      'postgres://u:clave-INVENTADA@db:0/regalos',
      'postgres://u:clave-INVENTADA@db:99999/regalos',
      'http://db-inventada:5432/regalos',
    ]) {
      try {
        cargarConfig(esquema, { DATABASE_URL_COLA: cola });
        expect.unreachable();
      } catch (e) {
        expect(e).toBeInstanceOf(ErrorConfig);
        expect((e as ErrorConfig).variables).toStrictEqual(['DATABASE_URL_COLA']);
      }
    }
  });
});

describe('esquemaPruebasDb · cuatro usuarios (ADR 0019)', () => {
  const URL_APP = 'postgres://regalos_app:regalos_app_dev@localhost:5432/regalos';
  const URL_COLA = 'postgres://regalos_cola:regalos_cola_dev@localhost:5432/regalos';
  const URL_MIGRADOR = 'postgres://regalos_migrador:regalos_migrador_dev@localhost:5432/regalos';
  const URL_ADMIN = 'postgres://regalos:regalos_dev@localhost:5432/regalos';
  const INVENTADAS = {
    DATABASE_URL: 'postgres://app_inventada:clave-1-INVENTADA@db-inventada:5433/x',
    DATABASE_URL_COLA: 'postgres://cola_inventada:clave-2-INVENTADA@db-inventada:5433/x',
    DATABASE_URL_MIGRADOR: 'postgres://migrador_inventado:clave-3-INVENTADA@db-inventada:5433/x',
    DATABASE_URL_ADMIN: 'postgres://admin_inventado:clave-4-INVENTADA@db-inventada:5433/x',
  };

  it('sin variables (desarrollo): una URL local por usuario', () => {
    expect(cargarConfig(esquemaPruebasDb, {})).toStrictEqual({
      entorno: 'desarrollo',
      app: URL_APP,
      cola: URL_COLA,
      migrador: URL_MIGRADOR,
      admin: URL_ADMIN,
    });
  });

  it('ENTORNO=prueba usa los mismos defectos locales', () => {
    expect(cargarConfig(esquemaPruebasDb, { ENTORNO: 'prueba' })).toStrictEqual({
      entorno: 'prueba',
      app: URL_APP,
      cola: URL_COLA,
      migrador: URL_MIGRADOR,
      admin: URL_ADMIN,
    });
  });

  it('cada variable llena su propio campo y las ajenas se ignoran', () => {
    expect(cargarConfig(esquemaPruebasDb, { ...INVENTADAS, OTRA_VARIABLE_INVENTADA: 'x' })).toStrictEqual({
      entorno: 'desarrollo',
      app: INVENTADAS.DATABASE_URL,
      cola: INVENTADAS.DATABASE_URL_COLA,
      migrador: INVENTADAS.DATABASE_URL_MIGRADOR,
      admin: INVENTADAS.DATABASE_URL_ADMIN,
    });
  });

  it('produccion sin variables falla con las cuatro, en orden alfabético', () => {
    try {
      cargarConfig(esquemaPruebasDb, { ENTORNO: 'produccion' });
      expect.unreachable();
    } catch (e) {
      expect(e).toBeInstanceOf(ErrorConfig);
      expect((e as ErrorConfig).variables).toStrictEqual([
        'DATABASE_URL',
        'DATABASE_URL_ADMIN',
        'DATABASE_URL_COLA',
        'DATABASE_URL_MIGRADOR',
      ]);
    }
  });

  it('una URL inválida lista solo el nombre de esa variable', () => {
    try {
      cargarConfig(esquemaPruebasDb, { DATABASE_URL_ADMIN: 'postgres://u:clave-INVENTADA@db:0/x' });
      expect.unreachable();
    } catch (e) {
      expect(e).toBeInstanceOf(ErrorConfig);
      expect((e as ErrorConfig).variables).toStrictEqual(['DATABASE_URL_ADMIN']);
      expect((e as ErrorConfig).message).not.toContain('clave-INVENTADA');
    }
  });
});
