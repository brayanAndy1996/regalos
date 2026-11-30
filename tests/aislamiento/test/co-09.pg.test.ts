// Spec 004 · T6 · CO-09 a nivel de base (CA-1, CA-2) y vitrina pública (CA-6), solo con la API
// pública de @regalos/db contra Postgres real. Datos inventados del arnés: T1, T2 e INEXISTENTE.
import { crearContextoTienda, enPublico, enTienda, type Tx } from '@regalos/db';
import { afterAll, beforeEach, describe, expect, it } from 'vitest';
import {
  INEXISTENTE,
  NOTA_T1,
  NOTA_T2,
  T1,
  T2,
  conCliente,
  falloDe,
  hayBase,
  limpiarBase,
  prepararBase,
} from './apoyo.js';

const conBase = await hayBase();

/** Id nuevo, inventado, que ninguna prueba siembra. */
const NOTA_NUEVA = '0192f0a0-0000-7000-8000-0000000000b1';

type Fila = Record<string, unknown>;

/** Corre una consulta dentro de `enTienda` con la tienda dada y devuelve filas y filas afectadas. */
async function comoTienda(tiendaId: string, consulta: string): Promise<{ filas: Fila[]; afectadas: number | null }> {
  return enTienda(crearContextoTienda(tiendaId), async (tx: Tx) => {
    const r = await tx.execute(consulta);
    return { filas: r.rows, afectadas: r.rowCount };
  });
}

async function comoPublico(consulta: string): Promise<Fila[]> {
  return enPublico(async (tx: Tx) => (await tx.execute(consulta)).rows);
}

/** Estado real de la base, leído como admin (sin RLS). */
async function notasComoAdmin(): Promise<Fila[]> {
  return conCliente('admin', async (c) => (await c.query('SELECT id, tienda_id, texto FROM public.notas_prueba ORDER BY id')).rows);
}

async function tiendasComoAdmin(): Promise<Fila[]> {
  return conCliente('admin', async (c) => (await c.query('SELECT id, nombre, estado FROM public.tiendas ORDER BY id')).rows);
}

const NOTAS_SEMBRADAS = [
  { id: NOTA_T1.id, tienda_id: T1.id, texto: NOTA_T1.texto },
  { id: NOTA_T2.id, tienda_id: T2.id, texto: NOTA_T2.texto },
];
const TIENDAS_SEMBRADAS = [
  { id: T1.id, nombre: T1.nombre, estado: T1.estado },
  { id: T2.id, nombre: T2.nombre, estado: T2.estado },
];

describe.skipIf(!conBase)('CO-09 a nivel de base: una tienda no ve ni toca datos de otra', () => {
  beforeEach(prepararBase);
  afterAll(limpiarBase);

  describe('CA-1 · lectura', () => {
    it('T2 busca por id la nota de T1: 0 filas sin error, igual que un id inexistente', async () => {
      const deT1 = await comoTienda(T2.id, `SELECT id FROM public.notas_prueba WHERE id = '${NOTA_T1.id}'`);
      const inexistente = await comoTienda(T2.id, `SELECT id FROM public.notas_prueba WHERE id = '${INEXISTENTE}'`);
      expect(deT1).toEqual({ filas: [], afectadas: 0 });
      expect(deT1).toEqual(inexistente);
    });

    it('T1 busca por id su nota: 1 fila', async () => {
      const r = await comoTienda(T1.id, `SELECT id, tienda_id FROM public.notas_prueba WHERE id = '${NOTA_T1.id}'`);
      expect(r.filas).toEqual([{ id: NOTA_T1.id, tienda_id: T1.id }]);
    });

    it('sin filtro o filtrando por la tienda ajena, cada tienda ve solo su nota', async () => {
      const todas = 'SELECT id, tienda_id FROM public.notas_prueba ORDER BY id';
      expect((await comoTienda(T1.id, todas)).filas).toEqual([{ id: NOTA_T1.id, tienda_id: T1.id }]);
      expect((await comoTienda(T2.id, todas)).filas).toEqual([{ id: NOTA_T2.id, tienda_id: T2.id }]);
      const deT1 = await comoTienda(T2.id, `SELECT id FROM public.notas_prueba WHERE tienda_id = '${T1.id}'`);
      expect(deT1.filas).toEqual([]);
    });

    it('una tienda inexistente no ve ninguna nota', async () => {
      const r = await comoTienda(INEXISTENTE, 'SELECT id FROM public.notas_prueba');
      expect(r.filas).toEqual([]);
    });

    it('en `tiendas`, cada tienda ve solo la suya (también la suspendida)', async () => {
      const todas = 'SELECT id, nombre FROM public.tiendas ORDER BY id';
      expect((await comoTienda(T1.id, todas)).filas).toEqual([{ id: T1.id, nombre: T1.nombre }]);
      expect((await comoTienda(T2.id, todas)).filas).toEqual([{ id: T2.id, nombre: T2.nombre }]);
      const t1DesdeT2 = await comoTienda(T2.id, `SELECT id FROM public.tiendas WHERE id = '${T1.id}'`);
      expect(t1DesdeT2.filas).toEqual([]);
      expect((await comoTienda(INEXISTENTE, todas)).filas).toEqual([]);
    });
  });

  describe('CA-2 · escritura', () => {
    it('control: T2 sí actualiza su propia nota (el 0 de abajo es por RLS, no por falta de permisos)', async () => {
      const r = await comoTienda(T2.id, `UPDATE public.notas_prueba SET texto = 'editada' WHERE id = '${NOTA_T2.id}'`);
      expect(r.afectadas).toBe(1);
    });

    it('UPDATE de T2 sobre el id de T1: 0 filas afectadas y T1 intacta', async () => {
      const r = await comoTienda(
        T2.id,
        `UPDATE public.notas_prueba SET texto = 'pisada' WHERE id = '${NOTA_T1.id}' RETURNING id`,
      );
      expect(r).toEqual({ filas: [], afectadas: 0 });
      expect(await notasComoAdmin()).toEqual(NOTAS_SEMBRADAS);
    });

    it('DELETE de T2 sobre el id de T1: 0 filas afectadas y T1 intacta', async () => {
      const r = await comoTienda(T2.id, `DELETE FROM public.notas_prueba WHERE id = '${NOTA_T1.id}' RETURNING id`);
      expect(r).toEqual({ filas: [], afectadas: 0 });
      expect(await notasComoAdmin()).toEqual(NOTAS_SEMBRADAS);
    });

    it('INSERT de T2 con `tienda_id` de T1: code 42501 y nada insertado', async () => {
      const fallo = await falloDe(
        comoTienda(
          T2.id,
          `INSERT INTO public.notas_prueba (id, tienda_id, texto) VALUES ('${NOTA_NUEVA}', '${T1.id}', 'intrusa')`,
        ),
      );
      expect(fallo).toMatchObject({ codigo: '42501' });
      expect(await notasComoAdmin()).toEqual(NOTAS_SEMBRADAS);
    });

    it('UPDATE de T2 que pasa su propia nota a T1: code 42501 y nada cambia', async () => {
      const fallo = await falloDe(
        comoTienda(T2.id, `UPDATE public.notas_prueba SET tienda_id = '${T1.id}' WHERE id = '${NOTA_T2.id}'`),
      );
      expect(fallo).toMatchObject({ codigo: '42501' });
      expect(await notasComoAdmin()).toEqual(NOTAS_SEMBRADAS);
    });

    it('en `tiendas`, una tienda no escribe (en 004 solo SELECT): code 42501 y nada cambia', async () => {
      for (const consulta of [
        `UPDATE public.tiendas SET nombre = 'pisada' WHERE id = '${T2.id}'`,
        `DELETE FROM public.tiendas WHERE id = '${T2.id}'`,
        `INSERT INTO public.tiendas (id, nombre, estado, creada_en) VALUES ('${INEXISTENTE}', 'intrusa', 'activa', now())`,
      ]) {
        expect(await falloDe(comoTienda(T2.id, consulta)), consulta).toMatchObject({ codigo: '42501' });
      }
      expect(await tiendasComoAdmin()).toEqual(TIENDAS_SEMBRADAS);
    });
  });

  describe('CA-6 · enPublico', () => {
    it('lee de `publico.tiendas_activas` exactamente T1 (T2 está suspendida)', async () => {
      expect(await comoPublico('SELECT * FROM publico.tiendas_activas ORDER BY id')).toEqual([
        { id: T1.id, nombre: 'Florería Rosa' },
      ]);
    });

    it.each([
      ['public.tiendas', 'SELECT id FROM public.tiendas'],
      ['public.notas_prueba', 'SELECT id FROM public.notas_prueba'],
    ])('SELECT a %s: code 42501', async (_nombre, consulta) => {
      expect(await falloDe(comoPublico(consulta))).toMatchObject({ codigo: '42501' });
    });

    it.each([
      ['INSERT en la vista', `INSERT INTO publico.tiendas_activas (id, nombre) VALUES ('${INEXISTENTE}', 'intrusa')`],
      ['UPDATE de la vista', "UPDATE publico.tiendas_activas SET nombre = 'pisada'"],
      ['DELETE de la vista', 'DELETE FROM publico.tiendas_activas'],
      [
        'INSERT en tiendas',
        `INSERT INTO public.tiendas (id, nombre, estado, creada_en) VALUES ('${INEXISTENTE}', 'intrusa', 'activa', now())`,
      ],
      ['UPDATE de tiendas', "UPDATE public.tiendas SET nombre = 'pisada'"],
      ['DELETE de tiendas', 'DELETE FROM public.tiendas'],
      [
        'INSERT en notas_prueba',
        `INSERT INTO public.notas_prueba (id, tienda_id, texto) VALUES ('${NOTA_NUEVA}', '${T1.id}', 'intrusa')`,
      ],
      ['UPDATE de notas_prueba', "UPDATE public.notas_prueba SET texto = 'pisada'"],
      ['DELETE de notas_prueba', 'DELETE FROM public.notas_prueba'],
      ['TRUNCATE de notas_prueba', 'TRUNCATE public.notas_prueba'],
      ['crear tabla en publico', 'CREATE TABLE publico.intrusa (id int)'],
      ['crear tabla en public', 'CREATE TABLE public.intrusa (id int)'],
      ['crear tabla temporal', 'CREATE TEMP TABLE intrusa (id int)'],
    ])('toda escritura falla (%s): code 42501 y nada cambia', async (_caso, consulta) => {
      expect(await falloDe(comoPublico(consulta))).toMatchObject({ codigo: '42501' });
      expect(await tiendasComoAdmin()).toEqual(TIENDAS_SEMBRADAS);
      expect(await notasComoAdmin()).toEqual(NOTAS_SEMBRADAS);
    });
  });
});
