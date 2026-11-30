// Spec 004 · T2 · Autoprueba del arnés contra Postgres real (`test:pg`).
// Sin servidor en `desarrollo` queda omitida (no en verde); ver hayBase() en index.ts.
import { randomBytes } from 'node:crypto';
import { afterAll, describe, expect, it } from 'vitest';
import {
  FaltanMigraciones,
  NOTA_T1,
  NOTA_T2,
  T1,
  T2,
  comprobarMigraciones,
  conBaseDeDatos,
  conCliente,
  hayBase,
  limpiarBase,
  prepararBase,
  urlDe,
} from './index.js';

const conBase = await hayBase();

describe.skipIf(!conBase)('arnés de pruebas de Postgres', () => {
  it('contra una base sin migraciones falla con «faltan migraciones» y nombra `tiendas`', async () => {
    const nombre = `arnes_vacia_${randomBytes(4).toString('hex')}`;
    await conCliente('admin', (c) => c.query(`CREATE DATABASE ${nombre}`));
    try {
      const fallo = await comprobarMigraciones(conBaseDeDatos(urlDe('admin'), nombre)).catch((e: unknown) => e);
      expect(fallo).toBeInstanceOf(FaltanMigraciones);
      expect((fallo as Error).message).toMatch(/^faltan migraciones/);
      expect((fallo as FaltanMigraciones).faltan).toContain('tiendas');
    } finally {
      await conCliente('admin', (c) => c.query(`DROP DATABASE ${nombre} WITH (FORCE)`));
    }
  });

  describe('con las migraciones reales', () => {
    afterAll(limpiarBase);

    it('siembra exactamente T1, T2 y una nota por tienda, y limpia todo', async () => {
      await prepararBase();
      await prepararBase(); // idempotente: la segunda corrida no duplica ni falla
      const leer = () =>
        conCliente('admin', async (c) => ({
          tiendas: (await c.query('SELECT id, nombre, estado FROM public.tiendas ORDER BY id')).rows,
          notas: (await c.query('SELECT id, tienda_id FROM public.notas_prueba ORDER BY id')).rows,
        }));
      expect(await leer()).toEqual({
        tiendas: [
          { id: T1.id, nombre: T1.nombre, estado: T1.estado },
          { id: T2.id, nombre: T2.nombre, estado: T2.estado },
        ],
        notas: [
          { id: NOTA_T1.id, tienda_id: T1.id },
          { id: NOTA_T2.id, tienda_id: T2.id },
        ],
      });
      await limpiarBase();
      expect(await leer()).toEqual({ tiendas: [], notas: [] });
    });

    it('aplica `notas_prueba` con dueño regalos_migrador y RLS habilitada y forzada', async () => {
      await prepararBase();
      const { rows } = await conCliente('admin', (c) =>
        c.query<{ dueno: string; rls: boolean; forzada: boolean }>(
          `SELECT pg_get_userbyid(relowner) AS dueno, relrowsecurity AS rls, relforcerowsecurity AS forzada
             FROM pg_class WHERE oid = 'public.notas_prueba'::regclass`,
        ),
      );
      expect(rows).toEqual([{ dueno: 'regalos_migrador', rls: true, forzada: true }]);
    });
  });
});
