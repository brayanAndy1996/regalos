// Spec 004 · Hallazgo H-24 (A-4) · RLS forzada en `pgboss.job_common` (migración cola/0003_rls_trabajos.sql).
// Una tienda solo encola trabajos cuyo `data.tiendaId` es su propia tienda (texto canónico, en minúsculas);
// cualquier otro `data` da 42501 y no deja nada. La plataforma sigue encolando con `enPlataforma`, y pg-boss
// (regalos_cola, dueño) sigue tomando y completando trabajos con la RLS forzada.
// Se encola como lo hará la aplicación: `boss.send`/`boss.insert` con `dbParaBoss(tx)` dentro del envoltorio.
// Datos inventados (Ley 29733): T1 «Florería Rosa», T2 «Peluches Amor» y payloads sin datos personales.
import { sql } from 'drizzle-orm';
import { PgBoss } from 'pg-boss';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { crearContextoPlataforma, crearContextoTienda, dbParaBoss, enPlataforma, enTienda, type Tx } from '../src/index.js';
import { T1, T2, conCliente, hayBase, urlDe } from './arnes/index.js';
import { codigoPg, fallo, filas, usarBase } from './ayuda.js';

const conBase = await hayBase();

const COLA = 'prueba.cola-tienda-004';
const enT1 = <T>(fn: (tx: Tx) => Promise<T>) => enTienda(crearContextoTienda(T1.id), fn);
const enT2 = <T>(fn: (tx: Tx) => Promise<T>) => enTienda(crearContextoTienda(T2.id), fn);
const plataforma = () => crearContextoPlataforma('pruebas-cola');

/** Ids inventados para trabajos con id propio (forma de UUID v7). */
const TRABAJO_A = '0192f0a0-0000-7000-8000-0000000000c1';
const TRABAJO_B = '0192f0a0-0000-7000-8000-0000000000c2';

interface Trabajo {
  id: string;
  data: Record<string, unknown> | null;
  state: string;
}

/** Trabajos de la cola de prueba tal como están en la base, leídos como admin (sin RLS). */
function trabajosComoAdmin(): Promise<Trabajo[]> {
  return conCliente('admin', async (c) => {
    const { rows } = await c.query<Trabajo>(
      'SELECT id::text, data, state::text FROM pgboss.job WHERE name = $1 ORDER BY created_on, id',
      [COLA],
    );
    return rows;
  });
}

function vaciarCola(): Promise<void> {
  return conCliente('admin', async (c) => {
    await c.query('DELETE FROM pgboss.job WHERE name = $1', [COLA]);
  });
}

describe.skipIf(!conBase)('H-24 · RLS de pgboss.job_common', () => {
  usarBase('una vez');

  let boss: PgBoss | undefined;
  const jefe = (): PgBoss => {
    if (!boss) throw new Error('pg-boss no arrancó');
    return boss;
  };

  beforeAll(async () => {
    // Como el worker: regalos_cola, sin instalar ni migrar el esquema (eso lo hace migrar.ts).
    boss = new PgBoss({ connectionString: urlDe('cola'), schedule: false, supervise: false, migrate: false, createSchema: false });
    boss.on('error', () => undefined);
    await boss.start();
    await boss.deleteQueue(COLA).catch(() => undefined);
    await boss.createQueue(COLA);
  });

  beforeEach(vaciarCola);

  afterAll(async () => {
    await vaciarCola().catch(() => undefined);
    await boss?.deleteQueue(COLA).catch(() => undefined);
    await boss?.stop({ graceful: false }).catch(() => undefined);
  });

  it('el catálogo: RLS habilitada y forzada en job_common', async () => {
    const [f] = await conCliente('admin', async (c) => {
      const { rows } = await c.query<{ rls: boolean; forzada: boolean }>(
        "SELECT relrowsecurity AS rls, relforcerowsecurity AS forzada FROM pg_class WHERE oid = 'pgboss.job_common'::regclass",
      );
      return rows;
    });
    expect(f).toEqual({ rls: true, forzada: true });
  });

  describe('app_tienda encola con boss.send dentro de enTienda', () => {
    it('con su propio tiendaId: devuelve el id y deja 1 trabajo created con ese data', async () => {
      const id = await enT1((tx) => jefe().send(COLA, { tiendaId: T1.id, motivo: 'aviso de prueba' }, { db: dbParaBoss(tx) }));
      expect(id).toEqual(expect.any(String));
      expect(await trabajosComoAdmin()).toEqual([{ id, data: { tiendaId: T1.id, motivo: 'aviso de prueba' }, state: 'created' }]);
    });

    it('cada tienda con el suyo: T2 también encola (la política no está atada a T1)', async () => {
      const id = await enT2((tx) => jefe().send(COLA, { tiendaId: T2.id }, { db: dbParaBoss(tx) }));
      expect(await trabajosComoAdmin()).toEqual([{ id, data: { tiendaId: T2.id }, state: 'created' }]);
    });

    it('si la función lanza después de encolar, el trabajo se revierte', async () => {
      const e = await fallo(
        enT1(async (tx) => {
          await jefe().send(COLA, { tiendaId: T1.id }, { db: dbParaBoss(tx) });
          throw new Error('revertir');
        }),
      );
      expect((e as Error).message).toBe('revertir');
      expect(await trabajosComoAdmin()).toEqual([]);
    });

    it.each<[string, object | null]>([
      ['el tiendaId de otra tienda', { tiendaId: T2.id }],
      ['sin tiendaId', { motivo: 'sin tienda' }],
      ['data vacío', {}],
      ['data null', null],
      ['tiendaId que no es UUID', { tiendaId: 'florería-rosa' }],
      ['tiendaId vacío', { tiendaId: '' }],
      ['tiendaId en mayúsculas', { tiendaId: T1.id.toUpperCase() }],
      ['tiendaId con espacios', { tiendaId: ` ${T1.id} ` }],
      ['tiendaId sin guiones', { tiendaId: T1.id.replaceAll('-', '') }],
      ['tiendaId con llaves', { tiendaId: `{${T1.id}}` }],
      ['tiendaId numérico', { tiendaId: 1 }],
      ['tiendaId como lista', { tiendaId: [T1.id] }],
      ['tiendaId anidado', { tiendaId: { id: T1.id } }],
      ['tiendaId null', { tiendaId: null }],
      ['tiendaId propio solo en otra clave', { tienda: T1.id, tienda_id: T1.id }],
    ])('con %s: 42501 y no queda ningún trabajo', async (_caso, data) => {
      const e = await fallo(enT1((tx) => jefe().send(COLA, data, { db: dbParaBoss(tx) })));
      expect(codigoPg(e), String(e)).toBe('42501');
      expect(await trabajosComoAdmin()).toEqual([]);
    });

    it('después de un 42501, la misma tienda sigue encolando con su tiendaId (la conexión vuelve limpia)', async () => {
      await fallo(enT1((tx) => jefe().send(COLA, { tiendaId: T2.id }, { db: dbParaBoss(tx) })));
      const id = await enT1((tx) => jefe().send(COLA, { tiendaId: T1.id }, { db: dbParaBoss(tx) }));
      expect((await trabajosComoAdmin()).map((t) => t.id)).toEqual([id]);
    });
  });

  describe('app_tienda encola en lote con boss.insert', () => {
    it('un lote de su propia tienda entra completo', async () => {
      const ids = await enT1((tx) =>
        jefe().insert(COLA, [{ data: { tiendaId: T1.id, n: 1 } }, { data: { tiendaId: T1.id, n: 2 } }], {
          db: dbParaBoss(tx),
          returnId: true,
        }),
      );
      expect(ids).toHaveLength(2);
      expect((await trabajosComoAdmin()).map((t) => t.data).sort((a, b) => Number(a?.n) - Number(b?.n))).toEqual([
        { tiendaId: T1.id, n: 1 },
        { tiendaId: T1.id, n: 2 },
      ]);
    });

    it.each<[string, object[]]>([
      ['propio y de otra tienda', [{ data: { tiendaId: T1.id } }, { data: { tiendaId: T2.id } }]],
      ['de otra tienda y propio', [{ data: { tiendaId: T2.id } }, { data: { tiendaId: T1.id } }]],
      ['propio y sin tiendaId', [{ data: { tiendaId: T1.id } }, { data: { motivo: 'sin tienda' } }]],
      ['propio y en mayúsculas', [{ data: { tiendaId: T1.id } }, { data: { tiendaId: T1.id.toUpperCase() } }]],
    ])('un lote mixto (%s): 42501 y no entra ninguno', async (_caso, lote) => {
      const e = await fallo(enT1((tx) => jefe().insert(COLA, lote, { db: dbParaBoss(tx), returnId: true })));
      expect(codigoPg(e), String(e)).toBe('42501');
      expect(await trabajosComoAdmin()).toEqual([]);
    });
  });

  describe('ON CONFLICT DO NOTHING por id repetido', () => {
    it('la misma tienda repite el id: el segundo no inserta ni falla (devuelve null)', async () => {
      const primero = await enT1((tx) => jefe().send(COLA, { tiendaId: T1.id, n: 1 }, { db: dbParaBoss(tx), id: TRABAJO_A }));
      const segundo = await enT1((tx) => jefe().send(COLA, { tiendaId: T1.id, n: 2 }, { db: dbParaBoss(tx), id: TRABAJO_A }));
      expect(primero).toBe(TRABAJO_A);
      expect(segundo).toBeNull();
      expect(await trabajosComoAdmin()).toEqual([{ id: TRABAJO_A, data: { tiendaId: T1.id, n: 1 }, state: 'created' }]);
    });

    it('en un lote, el id ya existente se omite y el nuevo entra', async () => {
      await enT1((tx) => jefe().send(COLA, { tiendaId: T1.id, n: 1 }, { db: dbParaBoss(tx), id: TRABAJO_A }));
      const ids = await enT1((tx) =>
        jefe().insert(
          COLA,
          [
            { id: TRABAJO_A, data: { tiendaId: T1.id, n: 2 } },
            { id: TRABAJO_B, data: { tiendaId: T1.id, n: 3 } },
          ],
          { db: dbParaBoss(tx), returnId: true },
        ),
      );
      expect(ids).toEqual([TRABAJO_B]);
      expect((await trabajosComoAdmin()).map((t) => [t.id, t.data?.n])).toEqual(
        expect.arrayContaining([
          [TRABAJO_A, 1],
          [TRABAJO_B, 3],
        ]),
      );
      expect(await trabajosComoAdmin()).toHaveLength(2);
    });

    it('el id de un trabajo de otra tienda: no inserta, no falla y no toca el trabajo ajeno', async () => {
      await enT2((tx) => jefe().send(COLA, { tiendaId: T2.id }, { db: dbParaBoss(tx), id: TRABAJO_A }));
      const r = await enT1((tx) => jefe().send(COLA, { tiendaId: T1.id }, { db: dbParaBoss(tx), id: TRABAJO_A }));
      expect(r).toBeNull();
      expect(await trabajosComoAdmin()).toEqual([{ id: TRABAJO_A, data: { tiendaId: T2.id }, state: 'created' }]);
    });

    it('un id repetido no salva un data ajeno: con el tiendaId de otra tienda sigue dando 42501', async () => {
      await enT2((tx) => jefe().send(COLA, { tiendaId: T2.id }, { db: dbParaBoss(tx), id: TRABAJO_A }));
      const e = await fallo(enT1((tx) => jefe().send(COLA, { tiendaId: T2.id }, { db: dbParaBoss(tx), id: TRABAJO_A })));
      expect(codigoPg(e), String(e)).toBe('42501');
      expect(await trabajosComoAdmin()).toEqual([{ id: TRABAJO_A, data: { tiendaId: T2.id }, state: 'created' }]);
    });
  });

  describe('enPlataforma (el eco) sigue encolando', () => {
    it('sin tiendaId: 1 trabajo al confirmar y nada al revertir', async () => {
      const id = await enPlataforma(plataforma(), (tx) => jefe().send(COLA, { mensaje: 'hola eco' }, { db: dbParaBoss(tx) }));
      expect(id).toEqual(expect.any(String));
      await fallo(
        enPlataforma(plataforma(), async (tx) => {
          await jefe().send(COLA, { mensaje: 'revertido' }, { db: dbParaBoss(tx) });
          throw new Error('revertir');
        }),
      );
      expect(await trabajosComoAdmin()).toEqual([{ id, data: { mensaje: 'hola eco' }, state: 'created' }]);
    });

    it('con el tiendaId de cualquier tienda y en lote (la plataforma encola para todas)', async () => {
      const ids = await enPlataforma(plataforma(), (tx) =>
        jefe().insert(COLA, [{ data: { tiendaId: T1.id } }, { data: { tiendaId: T2.id } }], { db: dbParaBoss(tx), returnId: true }),
      );
      expect(ids).toHaveLength(2);
      expect(await trabajosComoAdmin()).toHaveLength(2);
    });
  });

  describe('regalos_cola (pg-boss) con la RLS forzada', () => {
    it('toma y completa un trabajo encolado por una tienda', async () => {
      const id = await enT1((tx) => jefe().send(COLA, { tiendaId: T1.id }, { db: dbParaBoss(tx) }));
      const tomados = await jefe().fetch(COLA);
      expect(tomados.map((t) => [t.id, t.data])).toEqual([[id, { tiendaId: T1.id }]]);
      expect((await trabajosComoAdmin())[0]?.state).toBe('active');

      await jefe().complete(COLA, id ?? '', { listo: true });
      expect(await trabajosComoAdmin()).toEqual([{ id, data: { tiendaId: T1.id }, state: 'completed' }]);
    });

    it('toma trabajos de las dos tiendas y de la plataforma, y marca uno como fallido', async () => {
      await enT1((tx) => jefe().send(COLA, { tiendaId: T1.id }, { db: dbParaBoss(tx) }));
      await enT2((tx) => jefe().send(COLA, { tiendaId: T2.id }, { db: dbParaBoss(tx) }));
      await enPlataforma(plataforma(), (tx) => jefe().send(COLA, { mensaje: 'eco' }, { db: dbParaBoss(tx) }));

      const tomados = await jefe().fetch(COLA, { batchSize: 10 });
      expect(tomados).toHaveLength(3);
      const [primero] = tomados;
      if (!primero) throw new Error('sin trabajos');
      await jefe().fail(COLA, primero.id, { motivo: 'prueba' });
      const trabajos = await trabajosComoAdmin();
      expect(trabajos.filter((t) => t.id !== primero.id).map((t) => t.state)).toEqual(['active', 'active']);
      // Con retry_limit por defecto (2) el fallo pasa a `retry`; sin reintentos sería `failed`.
      expect(['retry', 'failed']).toContain(trabajos.find((t) => t.id === primero.id)?.state);
    });

    it('lee y encola directamente (sin envoltorio) cualquier data', async () => {
      const id = await jefe().send(COLA, { tiendaId: T2.id, desde: 'worker' });
      expect(await jefe().getJobById(COLA, id ?? '')).toMatchObject({ id, data: { tiendaId: T2.id, desde: 'worker' } });
    });
  });

  describe('lo que app_tienda no puede hacer en job_common', () => {
    it('no lee data de trabajos (ni ajenos ni propios): 42501 por permiso de columna', async () => {
      await enT2((tx) => jefe().send(COLA, { tiendaId: T2.id, secreto: 'de la otra tienda' }, { db: dbParaBoss(tx) }));
      for (const consulta of [
        sql`SELECT data FROM pgboss.job_common`,
        sql`SELECT id FROM pgboss.job_common WHERE data ->> 'tiendaId' = ${T2.id}`,
        sql`SELECT * FROM pgboss.job_common`,
        sql`SELECT id FROM pgboss.job WHERE name = ${COLA}`,
      ]) {
        const e = await fallo(enT1((tx) => filas(tx, consulta)));
        expect(codigoPg(e), String(e)).toBe('42501');
      }
    });

    it('ve solo los ids de sus propios trabajos: los de otra tienda no aparecen', async () => {
      const propio = await enT1((tx) => jefe().send(COLA, { tiendaId: T1.id }, { db: dbParaBoss(tx) }));
      const ajeno = await enT2((tx) => jefe().send(COLA, { tiendaId: T2.id }, { db: dbParaBoss(tx) }));
      await enPlataforma(plataforma(), (tx) => jefe().send(COLA, { mensaje: 'eco' }, { db: dbParaBoss(tx) }));
      const vistos = await enT1((tx) => filas<{ id: string }>(tx, sql`SELECT id::text FROM pgboss.job_common`));
      expect(vistos).toEqual([{ id: propio }]);
      const porId = await enT1((tx) => filas(tx, sql`SELECT id FROM pgboss.job_common WHERE id = ${ajeno}::uuid`));
      expect(porId).toEqual([]);
    });

    it.each([
      ['state completed', sql`state`, sql`'completed'`],
      ['state active', sql`state`, sql`'active'`],
      ['state created explícito', sql`state`, sql`'created'`],
      ['output', sql`output`, sql`'{"listo":true}'::jsonb`],
      ['started_on', sql`started_on`, sql`now()`],
      ['retry_count', sql`retry_count`, sql`5`],
    ])('INSERT con %s (columna fuera del permiso): 42501 y nada se inserta', async (_caso, columna, valor) => {
      const data = JSON.stringify({ tiendaId: T1.id });
      const e = await fallo(
        enT1((tx) =>
          tx.execute(sql`INSERT INTO pgboss.job_common (id, name, data, ${columna})
                         VALUES (${TRABAJO_A}::uuid, ${COLA}, ${data}::jsonb, ${valor})`),
        ),
      );
      expect(codigoPg(e), String(e)).toBe('42501');
      expect(await trabajosComoAdmin()).toEqual([]);
    });

    it('INSERT crudo con las columnas permitidas y su tiendaId entra como created', async () => {
      const data = JSON.stringify({ tiendaId: T1.id });
      await enT1((tx) => tx.execute(sql`INSERT INTO pgboss.job_common (id, name, data) VALUES (${TRABAJO_A}::uuid, ${COLA}, ${data}::jsonb)`));
      expect(await trabajosComoAdmin()).toEqual([{ id: TRABAJO_A, data: { tiendaId: T1.id }, state: 'created' }]);
    });

    it('INSERT crudo sin la columna data: 42501', async () => {
      const e = await fallo(enT1((tx) => tx.execute(sql`INSERT INTO pgboss.job_common (id, name) VALUES (${TRABAJO_A}::uuid, ${COLA})`)));
      expect(codigoPg(e), String(e)).toBe('42501');
      expect(await trabajosComoAdmin()).toEqual([]);
    });

    it.each([
      ['UPDATE', sql`UPDATE pgboss.job_common SET state = 'completed'`],
      ['DELETE', sql`DELETE FROM pgboss.job_common`],
    ])('%s sobre job_common: 42501 y el trabajo propio sigue igual', async (_caso, sentencia) => {
      const id = await enT1((tx) => jefe().send(COLA, { tiendaId: T1.id }, { db: dbParaBoss(tx) }));
      const e = await fallo(enT1((tx) => tx.execute(sentencia)));
      expect(codigoPg(e), String(e)).toBe('42501');
      expect(await trabajosComoAdmin()).toEqual([{ id, data: { tiendaId: T1.id }, state: 'created' }]);
    });
  });
});
