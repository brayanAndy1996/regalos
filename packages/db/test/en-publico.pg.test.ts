// Spec 004 · T5 · `enPublico` contra Postgres real (CA-6) y comprobación antes del COMMIT.
// Datos inventados (Ley 29733): T1 «Florería Rosa» (activa), T2 «Peluches Amor» (suspendida).
import { sql } from 'drizzle-orm';
import { describe, expect, it } from 'vitest';
import { ContextoAlterado, enPublico } from '../src/index.js';
import { NOTA_T1, NOTA_T2, T1, T2, hayBase } from './arnes/index.js';
import { NOTA_NUEVA, codigoPg, estado, fallo, filas, hayEnCadena, notasComoAdmin, tiendasComoAdmin, usarBase } from './ayuda.js';

const conBase = await hayBase();

const prohibidas = {
  'SELECT a tiendas': sql`SELECT id FROM public.tiendas`,
  'SELECT a notas_prueba': sql`SELECT id FROM public.notas_prueba`,
  'INSERT en tiendas': sql`INSERT INTO public.tiendas (id, nombre, estado, creada_en) VALUES (${NOTA_NUEVA}, 'Tienda inventada', 'activa', now())`,
  'UPDATE de tiendas': sql`UPDATE public.tiendas SET nombre = 'cambiada'`,
  'DELETE de tiendas': sql`DELETE FROM public.tiendas`,
  'INSERT en notas_prueba': sql`INSERT INTO public.notas_prueba (id, tienda_id, texto) VALUES (${NOTA_NUEVA}, ${T1.id}, 'x')`,
  'UPDATE de notas_prueba': sql`UPDATE public.notas_prueba SET texto = 'cambiada'`,
  'DELETE de notas_prueba': sql`DELETE FROM public.notas_prueba`,
  'INSERT en tiendas_activas': sql`INSERT INTO publico.tiendas_activas (id, nombre) VALUES (${NOTA_NUEVA}, 'Tienda inventada')`,
  'UPDATE de tiendas_activas': sql`UPDATE publico.tiendas_activas SET nombre = 'cambiada'`,
  'DELETE de tiendas_activas': sql`DELETE FROM publico.tiendas_activas`,
};

describe.skipIf(!conBase)('enPublico', () => {
  usarBase();

  it('corre como app_publico, entra como regalos_app y sin app.tienda_id', async () => {
    const e = await enPublico(estado);
    expect(e).toMatchObject({ usuario: 'app_publico', sesion: 'regalos_app' });
    expect(e.tienda ?? '').toBe('');
  });

  it('CA-6: lee de tiendas_activas exactamente la tienda activa', async () => {
    await expect(enPublico((tx) => filas(tx, sql`SELECT * FROM publico.tiendas_activas ORDER BY id`))).resolves.toEqual([
      { id: T1.id, nombre: T1.nombre },
    ]);
  });

  it('CA-6: tiendas_activas expone solo id y nombre', async () => {
    const columnas = await enPublico((tx) =>
      filas<{ column_name: string }>(
        tx,
        sql`SELECT column_name FROM information_schema.columns
             WHERE table_schema = 'publico' AND table_name = 'tiendas_activas' ORDER BY ordinal_position`,
      ),
    );
    expect(columnas.map((c) => c.column_name)).toEqual(['id', 'nombre']);
  });

  it('CA-6: la tienda suspendida no aparece aunque se busque por id', async () => {
    await expect(
      enPublico((tx) => filas(tx, sql`SELECT id FROM publico.tiendas_activas WHERE id = ${T2.id}`)),
    ).resolves.toEqual([]);
  });

  for (const [nombre, consulta] of Object.entries(prohibidas)) {
    it(`CA-6: ${nombre} → 42501 y nada cambia`, async () => {
      const e = await fallo(enPublico((tx) => tx.execute(consulta)));
      expect(codigoPg(e)).toBe('42501');
      expect(await tiendasComoAdmin()).toEqual([
        { id: T1.id, nombre: T1.nombre, estado: T1.estado },
        { id: T2.id, nombre: T2.nombre, estado: T2.estado },
      ]);
      expect((await notasComoAdmin()).map((f) => f.id)).toEqual([NOTA_T1.id, NOTA_T2.id]);
    });
  }

  for (const [nombre, alterar] of Object.entries({
    'SET LOCAL ROLE app_plataforma': sql`SET LOCAL ROLE app_plataforma`,
    'SET LOCAL ROLE app_tienda': sql`SET LOCAL ROLE app_tienda`,
    'RESET ROLE': sql`RESET ROLE`,
  })) {
    it(`${nombre} dentro de enPublico → ContextoAlterado`, async () => {
      const e = await fallo(
        enPublico(async (tx) => {
          await tx.execute(alterar);
          return 'confirmado';
        }),
      );
      expect(hayEnCadena(e, ContextoAlterado), String(e)).toBe(true);
    });
  }
});
