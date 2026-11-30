// Spec 004 · T5 · `enPlataforma` contra Postgres real: CA-7 (ve todo) y CA-12 (encolar en la misma transacción).
// pg-boss conecta como regalos_cola (decisión 2, opción A); el trabajo se inserta con `dbParaBoss(tx)`
// dentro del envoltorio, como app_plataforma. Datos inventados (Ley 29733).
import { sql } from 'drizzle-orm';
import { PgBoss } from 'pg-boss';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { ContextoAlterado, crearContextoPlataforma, dbParaBoss, enPlataforma } from '../src/index.js';
import { NOTA_T1, NOTA_T2, T1, T2, conCliente, hayBase, urlDe } from './arnes/index.js';
import { NOTA_NUEVA, cadena, estado, fallo, filas, hayEnCadena, notasComoAdmin, usarBase } from './ayuda.js';

const conBase = await hayBase();

const plataforma = () => crearContextoPlataforma('pruebas-db');
const COLA = 'prueba.envoltorios-004';

function trabajosEnCola(): Promise<number> {
  return conCliente('admin', async (c) => {
    const { rows } = await c.query<{ n: number }>('SELECT count(*)::int AS n FROM pgboss.job WHERE name = $1', [COLA]);
    return rows[0]?.n ?? -1;
  });
}

describe.skipIf(!conBase)('enPlataforma', () => {
  usarBase();

  it('corre como app_plataforma, entra como regalos_app y sin app.tienda_id', async () => {
    const e = await enPlataforma(plataforma(), estado);
    expect(e).toMatchObject({ usuario: 'app_plataforma', sesion: 'regalos_app' });
    expect(e.tienda ?? '').toBe('');
  });

  it('CA-7: ve las dos notas de la tabla de prueba', async () => {
    await expect(
      enPlataforma(plataforma(), (tx) => filas(tx, sql`SELECT id::text, tienda_id::text FROM public.notas_prueba ORDER BY id`)),
    ).resolves.toEqual([
      { id: NOTA_T1.id, tienda_id: T1.id },
      { id: NOTA_T2.id, tienda_id: T2.id },
    ]);
  });

  it('CA-7: ve las dos tiendas, activa y suspendida', async () => {
    await expect(
      enPlataforma(plataforma(), (tx) => filas(tx, sql`SELECT id::text, nombre, estado FROM public.tiendas ORDER BY id`)),
    ).resolves.toEqual([
      { id: T1.id, nombre: T1.nombre, estado: T1.estado },
      { id: T2.id, nombre: T2.nombre, estado: T2.estado },
    ]);
  });

  it('confirma lo escrito al terminar bien y lo revierte si la función lanza', async () => {
    await enPlataforma(plataforma(), (tx) =>
      tx.execute(sql`INSERT INTO public.notas_prueba (id, tienda_id, texto) VALUES (${NOTA_NUEVA}, ${T1.id}, 'de plataforma')`),
    );
    expect(await notasComoAdmin()).toContainEqual({ id: NOTA_NUEVA, tienda_id: T1.id, texto: 'de plataforma' });

    const propio = new Error('revertir');
    const e = await fallo(
      enPlataforma(plataforma(), async (tx) => {
        await tx.execute(sql`DELETE FROM public.notas_prueba`);
        throw propio;
      }),
    );
    expect(cadena(e)).toContain(propio);
    expect((await notasComoAdmin()).map((f) => f.id)).toEqual([NOTA_T1.id, NOTA_T2.id, NOTA_NUEVA].sort());
  });

  for (const [nombre, alterar] of Object.entries({
    'SET LOCAL ROLE app_tienda': sql`SET LOCAL ROLE app_tienda`,
    'SET LOCAL ROLE app_publico': sql`SET LOCAL ROLE app_publico`,
    'RESET ROLE': sql`RESET ROLE`,
  })) {
    it(`${nombre} dentro de enPlataforma → ContextoAlterado y se revierte lo escrito`, async () => {
      const e = await fallo(
        enPlataforma(plataforma(), async (tx) => {
          await tx.execute(sql`DELETE FROM public.notas_prueba WHERE id = ${NOTA_T1.id}`);
          await tx.execute(alterar);
          return 'confirmado';
        }),
      );
      expect(hayEnCadena(e, ContextoAlterado), String(e)).toBe(true);
      expect((await notasComoAdmin()).map((f) => f.id)).toEqual([NOTA_T1.id, NOTA_T2.id]);
    });
  }

  describe('CA-12 · encolar con dbParaBoss dentro de enPlataforma', () => {
    let boss: PgBoss | undefined;

    beforeAll(async () => {
      // Como el worker: regalos_cola, sin instalar ni migrar el esquema (eso lo hace migrar.ts).
      boss = new PgBoss({ connectionString: urlDe('cola'), schedule: false, supervise: false, migrate: false, createSchema: false });
      boss.on('error', () => undefined);
      await boss.start();
      await boss.deleteQueue(COLA).catch(() => undefined);
      await boss.createQueue(COLA);
    });

    afterAll(async () => {
      await boss?.deleteQueue(COLA).catch(() => undefined);
      await boss?.stop({ graceful: false }).catch(() => undefined);
    });

    it('deja 1 trabajo al confirmar y 0 más al revertir', async () => {
      const b = boss;
      if (!b) throw new Error('pg-boss no arrancó');
      expect(await trabajosEnCola()).toBe(0);

      const id = await enPlataforma(plataforma(), (tx) => b.send(COLA, { n: 1 }, { db: dbParaBoss(tx) }));
      expect(id).toEqual(expect.any(String));
      expect(await trabajosEnCola()).toBe(1);

      const e = await fallo(
        enPlataforma(plataforma(), async (tx) => {
          await b.send(COLA, { n: 2 }, { db: dbParaBoss(tx) });
          throw new Error('revertir');
        }),
      );
      expect((e as Error).message).toBe('revertir');
      expect(await trabajosEnCola()).toBe(1);
    });

    it('el trabajo de la transacción no se ve fuera de ella hasta el COMMIT', async () => {
      const b = boss;
      if (!b) throw new Error('pg-boss no arrancó');
      const antes = await trabajosEnCola();
      const durante = await enPlataforma(plataforma(), async (tx) => {
        await b.send(COLA, { n: 3 }, { db: dbParaBoss(tx) });
        return trabajosEnCola();
      });
      expect(durante).toBe(antes);
      expect(await trabajosEnCola()).toBe(antes + 1);
    });
  });
});
