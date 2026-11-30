// Spec 004 · T7: `esquemaDb`, la conexión de `@regalos/db` (`conexion.ts` toma la URL de `@regalos/config`).
// La aplicación se conecta como `regalos_app`, nunca como migrador, cola ni superusuario. Datos inventados (Ley 29733).
import { describe, expect, expectTypeOf, it } from 'vitest';
import { cargarConfig, ErrorConfig } from './cargar.js';
import { type ConfigDb, esquemaDb } from './esquemas.js';
import * as raiz from './index.js';

const URL_APP = 'postgres://regalos_app:regalos_app_dev@localhost:5432/regalos';
const CLAVE = 'clave-INVENTADA-db-004';
const URL_INVENTADA = `postgres://app_inventada:${CLAVE}@db-inventada:5433/regalos_inventada`;

function errorDe(fn: () => unknown): ErrorConfig {
  try {
    fn();
  } catch (e) {
    expect(e).toBeInstanceOf(ErrorConfig);
    return e as ErrorConfig;
  }
  throw new Error('se esperaba ErrorConfig y no se lanzó nada');
}

describe('esquemaDb · regalos_app (ADR 0019)', () => {
  it('la raíz de @regalos/config lo exporta', () => {
    expect(raiz.esquemaDb).toBe(esquemaDb);
  });

  it('el resultado tiene solo entorno y baseDatosUrl', () => {
    const config: ConfigDb = cargarConfig(esquemaDb, {});
    expectTypeOf(config).toHaveProperty('baseDatosUrl').toEqualTypeOf<string>();
    expect(Object.keys(config).sort()).toStrictEqual(['baseDatosUrl', 'entorno']);
  });

  it('sin variables (desarrollo): la URL local de regalos_app', () => {
    expect(cargarConfig(esquemaDb, {})).toStrictEqual({ entorno: 'desarrollo', baseDatosUrl: URL_APP });
  });

  it('ENTORNO=prueba usa el mismo defecto local', () => {
    expect(cargarConfig(esquemaDb, { ENTORNO: 'prueba' })).toStrictEqual({ entorno: 'prueba', baseDatosUrl: URL_APP });
  });

  it('el defecto local no es el migrador, la cola ni el superusuario', () => {
    const { baseDatosUrl } = cargarConfig(esquemaDb, {});
    expect(new URL(baseDatosUrl).username).toBe('regalos_app');
  });

  it('DATABASE_URL reemplaza al defecto; las URL de cola, migrador y admin se ignoran', () => {
    expect(
      cargarConfig(esquemaDb, {
        ENTORNO: 'produccion',
        DATABASE_URL: URL_INVENTADA,
        DATABASE_URL_COLA: 'postgres://cola_inventada:x@db-inventada:5433/x',
        DATABASE_URL_MIGRADOR: 'postgres://migrador_inventado:x@db-inventada:5433/x',
        DATABASE_URL_ADMIN: 'postgres://admin_inventado:x@db-inventada:5433/x',
      }),
    ).toStrictEqual({ entorno: 'produccion', baseDatosUrl: URL_INVENTADA });
  });

  it('las URL de admin o migrador no reemplazan a una DATABASE_URL ausente', () => {
    const config = cargarConfig(esquemaDb, {
      DATABASE_URL_ADMIN: 'postgres://admin_inventado:x@db-inventada:5433/x',
      DATABASE_URL_MIGRADOR: 'postgres://migrador_inventado:x@db-inventada:5433/x',
    });
    expect(config.baseDatosUrl).toBe(URL_APP);
  });

  it('produccion sin DATABASE_URL falla y nombra solo esa variable', () => {
    expect(errorDe(() => cargarConfig(esquemaDb, { ENTORNO: 'produccion' })).variables).toStrictEqual(['DATABASE_URL']);
  });

  it.each([
    ['puerto 0', `postgres://u:${CLAVE}@db-inventada:0/x`],
    ['puerto fuera de rango', `postgres://u:${CLAVE}@db-inventada:99999/x`],
    ['protocolo http', `http://u:${CLAVE}@db-inventada:5432/x`],
    ['texto que no es URL', `no-es-url-${CLAVE}`],
  ])('URL inválida (%s): nombra DATABASE_URL sin mostrar la clave', (_caso, url) => {
    const e = errorDe(() => cargarConfig(esquemaDb, { DATABASE_URL: url }));
    expect(e.variables).toStrictEqual(['DATABASE_URL']);
    expect(e.message).not.toContain(CLAVE);
  });

  it('ENTORNO desconocido falla', () => {
    expect(errorDe(() => cargarConfig(esquemaDb, { ENTORNO: 'staging-inventado' })).variables).toContain('ENTORNO');
  });
});
