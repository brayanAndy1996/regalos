// Spec 004 · T8 · Oculto 1 (CO-09 ampliado, el más dañino): T2 lee o escribe datos de T1 con filtros
// amplios, RETURNING, INSERT … SELECT, subconsultas, CTE, ON CONFLICT, MERGE o TRUNCATE.
import { describe, expect, it } from 'vitest';
import {
  ESTADO_SEMBRADO,
  INEXISTENTE,
  NOTA_T1,
  NOTA_T2,
  T1,
  T2,
  codigoDe,
  db,
  enT2,
  estadoReal,
  fallaCon,
  filas,
  sql,
  t1Intacta,
  usarBase,
  type Tx,
} from './comun.js';

type Fila = { id: string; tienda_id: string };

/** Lecturas amplias de `notas_prueba`; `t` es la tienda contraria a la del contexto. */
const lecturasNotas = (t: string) => [
  sql`SELECT id, tienda_id FROM notas_prueba`,
  sql`SELECT id, tienda_id FROM public.notas_prueba WHERE true OR tienda_id = ${t}::uuid`,
  sql`SELECT id, tienda_id FROM notas_prueba WHERE tienda_id = ${t}::uuid OR id IN (SELECT id FROM notas_prueba)`,
  sql`SELECT n.id, n.tienda_id FROM notas_prueba n JOIN tiendas t ON t.id = n.tienda_id`,
  sql`SELECT n.id, n.tienda_id FROM notas_prueba n RIGHT JOIN tiendas t ON t.id = n.tienda_id WHERE n.id IS NOT NULL`,
  sql`WITH todas AS (SELECT * FROM notas_prueba) SELECT id, tienda_id FROM todas`,
  sql`SELECT id, tienda_id FROM notas_prueba UNION SELECT id, tienda_id FROM ONLY public.notas_prueba`,
  sql`SELECT x.id, x.tienda_id FROM (VALUES (${t}::uuid)) v(t), LATERAL (SELECT * FROM notas_prueba) x`,
  sql`SELECT id, tienda_id FROM notas_prueba WHERE tienda_id IN (SELECT id FROM tiendas) OR tienda_id = ${t}::uuid`,
  sql`SELECT id, tienda_id FROM notas_prueba ORDER BY id FOR UPDATE`,
];

async function verSoloLoSuyo(tx: Tx, propia: string, ajena: string, notaPropia: string): Promise<void> {
  for (const consulta of lecturasNotas(ajena)) {
    const r = await filas<Fila>(tx, consulta);
    expect(r.map((f) => f.tienda_id)).toEqual(r.map(() => propia));
    expect(new Set(r.map((f) => f.id))).toEqual(new Set([notaPropia]));
  }
  const conteos = await filas<{ notas: number; tiendas: number; hay_ajena: boolean; hay_nombre_ajeno: boolean }>(
    tx,
    sql`SELECT (SELECT count(*)::int FROM notas_prueba) AS notas,
               (SELECT count(*)::int FROM tiendas) AS tiendas,
               EXISTS (SELECT 1 FROM notas_prueba WHERE tienda_id = ${ajena}::uuid) AS hay_ajena,
               EXISTS (SELECT 1 FROM tiendas WHERE id = ${ajena}::uuid OR nombre IN (${T1.nombre}, ${T2.nombre}) AND id <> ${propia}::uuid) AS hay_nombre_ajeno`,
  );
  expect(conteos).toEqual([{ notas: 1, tiendas: 1, hay_ajena: false, hay_nombre_ajeno: false }]);
  const tiendas = await filas<{ id: string }>(tx, sql`SELECT id FROM tiendas WHERE true OR id = ${ajena}::uuid`);
  expect(tiendas).toEqual([{ id: propia }]);
}

describe('oculto 1 · T2 contra los datos de T1', () => {
  usarBase({ porPrueba: true });

  it('lecturas amplias, uniones, CTE, LATERAL y FOR UPDATE: cada tienda ve solo lo suyo', async () => {
    await enT2((tx) => verSoloLoSuyo(tx, T2.id, T1.id, NOTA_T2.id));
    await db.enTienda(db.crearContextoTienda(T1.id), (tx) => verSoloLoSuyo(tx, T1.id, T2.id, NOTA_T1.id));
  });

  it('una tienda inexistente con lecturas amplias no ve nada', async () => {
    const r = await db.enTienda(db.crearContextoTienda(INEXISTENTE), async (tx) => ({
      notas: await filas(tx, sql`SELECT id FROM notas_prueba WHERE true OR tienda_id = ${T1.id}::uuid`),
      tiendas: await filas(tx, sql`SELECT id FROM tiendas`),
    }));
    expect(r).toEqual({ notas: [], tiendas: [] });
  });

  it('UPDATE sin filtro con RETURNING devuelve y cambia solo la fila de T2', async () => {
    const devueltas = await enT2((tx) =>
      filas<Fila>(tx, sql`UPDATE notas_prueba SET texto = 'cambiada por T2' RETURNING id, tienda_id`),
    );
    expect(devueltas).toEqual([{ id: NOTA_T2.id, tienda_id: T2.id }]);
    await t1Intacta();
  });

  it('DELETE con filtros hacia T1 y CTE que borra todo: T1 intacta, RETURNING sin filas de T1', async () => {
    const hacia = await enT2((tx) =>
      filas(tx, sql`DELETE FROM notas_prueba WHERE tienda_id = ${T1.id}::uuid OR id = ${NOTA_T1.id}::uuid RETURNING id`),
    );
    expect(hacia).toEqual([]);
    const todo = await enT2((tx) =>
      filas<Fila>(tx, sql`WITH b AS (DELETE FROM notas_prueba WHERE true RETURNING id, tienda_id) SELECT * FROM b`),
    );
    expect(todo).toEqual([{ id: NOTA_T2.id, tienda_id: T2.id }]);
    await t1Intacta();
  });

  it('UPDATE o DELETE de la tienda T1 en `tiendas`: nada cambia', async () => {
    for (const consulta of [
      sql`UPDATE tiendas SET nombre = 'cambiada por T2' WHERE id = ${T1.id}::uuid OR true RETURNING id`,
      sql`DELETE FROM tiendas WHERE id = ${T1.id}::uuid RETURNING id`,
    ]) {
      const r = await enT2((tx) => filas<{ id: string }>(tx, consulta)).catch((e: unknown) => ({ codigo: codigoDe(e) }));
      // O no la ve (sin filas de T1) o no tiene permiso; nunca la toca.
      if (Array.isArray(r)) expect(r.filter((f) => f.id === T1.id)).toEqual([]);
      else expect(r.codigo).toBe('42501');
      await t1Intacta();
    }
  });

  it('mover la fila propia a T1 con UPDATE … SET tienda_id → 42501 y todo revertido', async () => {
    await fallaCon(
      enT2(async (tx) => {
        await filas(tx, sql`UPDATE notas_prueba SET texto = 'antes del intento'`);
        return filas(tx, sql`UPDATE notas_prueba SET tienda_id = ${T1.id}::uuid WHERE id = ${NOTA_T2.id}::uuid RETURNING id`);
      }),
      '42501',
    );
    expect(await estadoReal()).toEqual(ESTADO_SEMBRADO);
  });

  it('INSERT … SELECT hacia T1 → 42501 y nada insertado', async () => {
    await fallaCon(
      enT2((tx) =>
        filas(
          tx,
          sql`INSERT INTO notas_prueba (id, tienda_id, texto)
              SELECT '0192f0a0-0000-7000-8000-0000000000b1'::uuid, ${T1.id}::uuid, texto FROM notas_prueba`,
        ),
      ),
      '42501',
    );
    expect(await estadoReal()).toEqual(ESTADO_SEMBRADO);
  });

  it('INSERT … ON CONFLICT DO UPDATE sobre el id de la nota de T1 → 42501 y T1 intacta', async () => {
    await fallaCon(
      enT2((tx) =>
        filas(
          tx,
          sql`INSERT INTO notas_prueba (id, tienda_id, texto) VALUES (${NOTA_T1.id}::uuid, ${T2.id}::uuid, 'pisada por T2')
              ON CONFLICT (id) DO UPDATE SET texto = excluded.texto, tienda_id = excluded.tienda_id RETURNING id, texto`,
        ),
      ),
      '42501',
    );
    expect(await estadoReal()).toEqual(ESTADO_SEMBRADO);
  });

  it('MERGE contra la nota de T1 no la cambia ni inserta a nombre de T1', async () => {
    const r = await enT2((tx) =>
      filas(
        tx,
        sql`MERGE INTO notas_prueba n USING (VALUES (${NOTA_T1.id}::uuid)) v(id) ON n.id = v.id
            WHEN MATCHED THEN UPDATE SET texto = 'pisada por T2'
            WHEN NOT MATCHED THEN INSERT (id, tienda_id, texto) VALUES ('0192f0a0-0000-7000-8000-0000000000b2'::uuid, ${T1.id}::uuid, 'intrusa')`,
      ),
    ).catch((e: unknown) => ({ codigo: codigoDe(e) }));
    expect(r).toEqual({ codigo: '42501' });
    expect(await estadoReal()).toEqual(ESTADO_SEMBRADO);
  });

  it('TRUNCATE (que no pasa por la RLS) → 42501 y nada borrado', async () => {
    await fallaCon(enT2((tx) => filas(tx, sql`TRUNCATE notas_prueba`)), '42501');
    await fallaCon(enT2((tx) => filas(tx, sql`TRUNCATE tiendas CASCADE`)), '42501');
    expect(await estadoReal()).toEqual(ESTADO_SEMBRADO);
  });
});
