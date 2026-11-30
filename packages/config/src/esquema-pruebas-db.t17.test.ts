// Spec 004 · T17 · Mutantes de `esquemaPruebasDb`: con las cuatro URLs válidas, un entorno que no es de pruebas
// (`produccion`) falla y nombra solo `ENTORNO` (A-12, H-28). Datos inventados: ninguna URL ni clave es real.
import { describe, expect, it } from 'vitest';
import { cargarConfig, ErrorConfig } from './cargar.js';
import { esquemaPruebasDb } from './esquemas.js';

const CUATRO_URLS = {
  DATABASE_URL: 'postgres://app_inventada:clave-1-INVENTADA@db-inventada:5433/x',
  DATABASE_URL_COLA: 'postgres://cola_inventada:clave-2-INVENTADA@db-inventada:5433/x',
  DATABASE_URL_MIGRADOR: 'postgres://migrador_inventado:clave-3-INVENTADA@db-inventada:5433/x',
  DATABASE_URL_ADMIN: 'postgres://admin_inventado:clave-4-INVENTADA@db-inventada:5433/x',
};

describe('esquemaPruebasDb · solo desarrollo o prueba', () => {
  it('produccion con las cuatro URLs válidas falla y nombra solo ENTORNO', () => {
    try {
      cargarConfig(esquemaPruebasDb, { ENTORNO: 'produccion', ...CUATRO_URLS });
      expect.unreachable();
    } catch (e) {
      expect(e).toBeInstanceOf(ErrorConfig);
      expect((e as ErrorConfig).variables).toStrictEqual(['ENTORNO']);
      expect((e as ErrorConfig).message).not.toContain('INVENTADA');
    }
  });

  it('el problema es uno solo, propio, en ENTORNO y con su mensaje', () => {
    const r = esquemaPruebasDb.safeParse({ ENTORNO: 'produccion', ...CUATRO_URLS });
    expect(r.success).toBe(false);
    expect(r.error?.issues.map(({ code, path, message }) => ({ code, path, message }))).toStrictEqual([
      { code: 'custom', path: ['ENTORNO'], message: 'solo desarrollo o prueba' },
    ]);
  });

  it.each(['desarrollo', 'prueba'])('%s con las cuatro URLs carga sin problemas', (entorno) => {
    expect(cargarConfig(esquemaPruebasDb, { ENTORNO: entorno, ...CUATRO_URLS })).toStrictEqual({
      entorno,
      app: CUATRO_URLS.DATABASE_URL,
      cola: CUATRO_URLS.DATABASE_URL_COLA,
      migrador: CUATRO_URLS.DATABASE_URL_MIGRADOR,
      admin: CUATRO_URLS.DATABASE_URL_ADMIN,
    });
  });
});
