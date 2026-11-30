// Spec 004 · T15 · Ronda adversarial 2 contra Postgres real (`test:pg`): ataques a las correcciones de T14.
// Las que pasan quedan como regresión; cada una que falla lleva encima su hallazgo con severidad y causa raíz.
// Datos inventados (Ley 29733): T1, T2 y una nota por tienda del arnés.
import { sql } from 'drizzle-orm';
import { PgBoss } from 'pg-boss';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { crearContextoPlataforma, crearContextoTienda, dbParaBoss, enPlataforma, enTienda, type Tx } from '../src/index.js';
import { NOTA_T1, NOTA_T2, T1, T2, conCliente, hayBase, urlDe } from './arnes/index.js';
import { NOTA_NUEVA, codigoPg, esSesionAlterada, fallo, filas, notasComoAdmin, usarBase } from './ayuda.js';

const conBase = await hayBase();

const ctx = (id: string) => crearContextoTienda(id);
const COLA_EXCLUSIVA = 'prueba.adv2-exclusiva';
const COLA_CORTA = 'prueba.adv2-corta';
const COLA_NORMAL = 'prueba.adv2-normal';
const COLAS = [COLA_EXCLUSIVA, COLA_CORTA, COLA_NORMAL];

/** Inserta un trabajo crudo en `pgboss.job_common` dentro del `tx` (solo columnas que app_tienda puede escribir). */
function insertarTrabajo(tx: Tx, cola: string, data: string, extra = sql``) {
  return tx.execute(sql`INSERT INTO pgboss.job_common (name, data) VALUES (${cola}, ${data}::jsonb) ${extra}`);
}

/** Trabajos de una cola tal como están en la base, leídos como admin (sin RLS). */
function trabajosComoAdmin(cola: string): Promise<{ tienda: string | null; data: unknown }[]> {
  return conCliente('admin', async (c) => {
    const { rows } = await c.query<{ tienda: string | null; data: unknown }>(
      "SELECT data ->> 'tiendaId' AS tienda, data FROM pgboss.job_common WHERE name = $1 ORDER BY created_on",
      [cola],
    );
    return rows;
  });
}

describe.skipIf(!conBase)('T15 · ronda adversarial 2 (Postgres real)', () => {
  usarBase('cada prueba');

  describe('cola de pg-boss con RLS (cola/0002 y cola/0003)', () => {
    let boss: PgBoss | undefined;

    beforeAll(async () => {
      boss = new PgBoss({ connectionString: urlDe('cola'), schedule: false, supervise: false, migrate: false, createSchema: false });
      boss.on('error', () => undefined);
      await boss.start();
      for (const cola of COLAS) await boss.deleteQueue(cola).catch(() => undefined);
      await boss.createQueue(COLA_EXCLUSIVA, { policy: 'exclusive' });
      await boss.createQueue(COLA_CORTA, { policy: 'short' });
      await boss.createQueue(COLA_NORMAL);
    });

    afterAll(async () => {
      for (const cola of COLAS) await boss?.deleteQueue(cola).catch(() => undefined);
      await boss?.stop({ graceful: false }).catch(() => undefined);
    });

    it('`tiendaId` ajeno, en mayúsculas, con espacios, anidado, en arreglo o en un lote mixto → 42501 y nada insertado', async () => {
      const propio = JSON.stringify({ tiendaId: T2.id });
      const hostiles = [
        JSON.stringify({ tiendaId: T1.id }),
        JSON.stringify({ tiendaId: T2.id.toUpperCase() }),
        JSON.stringify({ tiendaId: ` ${T2.id}` }),
        JSON.stringify({ TiendaId: T2.id }),
        JSON.stringify({ x: { tiendaId: T2.id } }),
        JSON.stringify([{ tiendaId: T2.id }]),
        JSON.stringify({ tiendaId: [T2.id] }),
      ];
      for (const h of hostiles) {
        const e = await fallo(enTienda(ctx(T2.id), (tx) => insertarTrabajo(tx, COLA_NORMAL, h)));
        expect(codigoPg(e), h).toBe('42501');
      }
      const lote = await fallo(
        enTienda(ctx(T2.id), (tx) =>
          tx.execute(
            sql`INSERT INTO pgboss.job_common (name, data)
                VALUES (${COLA_NORMAL}, ${propio}::jsonb), (${COLA_NORMAL}, ${JSON.stringify({ tiendaId: T1.id })}::jsonb)`,
          ),
        ),
      );
      expect(codigoPg(lote), 'lote mixto').toBe('42501');
      // Claves duplicadas: jsonb se queda con la última; lo guardado debe ser solo la tienda propia.
      await enTienda(ctx(T2.id), (tx) =>
        insertarTrabajo(tx, COLA_NORMAL, `{"tiendaId":"${T1.id}","tiendaId":"${T2.id}"}`),
      );
      const guardados = await trabajosComoAdmin(COLA_NORMAL);
      expect(guardados.map((g) => g.tienda)).toEqual([T2.id]);
      expect(JSON.stringify(guardados)).not.toContain(T1.id);
    });

    it('ON CONFLICT DO UPDATE, INSERT … SELECT de notas ajenas, la tabla padre `pgboss.job` y `queue` entera → 42501 o nada', async () => {
      const propio = JSON.stringify({ tiendaId: T2.id });
      const prohibidos = [
        sql`INSERT INTO pgboss.job_common (name, data) VALUES (${COLA_NORMAL}, ${propio}::jsonb)
              ON CONFLICT (name, id) DO UPDATE SET data = excluded.data`,
        sql`INSERT INTO pgboss.job (name, data) VALUES (${COLA_NORMAL}, ${propio}::jsonb)`,
        sql`SELECT * FROM pgboss.queue`,
        sql`SELECT * FROM pgboss.job_dependency`,
        sql`COPY pgboss.job_common (name, data) TO STDOUT`,
      ];
      for (const p of prohibidos) {
        const e = await fallo(enTienda(ctx(T2.id), (tx) => tx.execute(p)));
        expect(codigoPg(e), String(e)).toBe('42501');
      }
      const copiadas = await enTienda(ctx(T2.id), (tx) =>
        filas(
          tx,
          sql`INSERT INTO pgboss.job_common (name, data)
                SELECT ${COLA_NORMAL}, jsonb_build_object('tiendaId', ${T2.id}::text, 'texto', texto)
                FROM public.notas_prueba WHERE tienda_id = ${T1.id}
              RETURNING id`,
        ),
      );
      expect(copiadas).toEqual([]);
      expect(JSON.stringify(await trabajosComoAdmin(COLA_NORMAL))).not.toContain(NOTA_T1.texto);
    });

    // Hallazgo B-1 (media): una tienda bloquea para siempre una cola `exclusive` (también `short`, `singleton`,
    // `stately`) a todas las demás. cola/0002 le deja escribir `policy`, `start_after`, `keep_until` y `singleton_*`
    // y la política de cola/0003 solo mira `data ->> 'tiendaId'`: T2 inserta un trabajo `policy = 'exclusive'` con
    // `start_after = 'infinity'`, que nunca se toma ni expira, y los índices únicos parciales de pg-boss
    // (`job_common_i6`, `i1`, `i3`, `i4`) no miran la RLS, así que el `send` de T1 cae en `ON CONFLICT DO NOTHING`
    // y devuelve `null` sin error: T1 no se entera (riesgo «invisible»). Causa raíz: el permiso por columnas de H-24
    // limitó el estado pero no las columnas que deciden la unicidad y el momento de ejecución (`policy` debería
    // salir siempre de `pgboss.queue`, `start_after`/`keep_until` acotados, `singleton_*` con la tienda).
    it('T2 no bloquea con un trabajo propio el `send` de T1 en una cola exclusiva', async () => {
      await enTienda(ctx(T2.id), (tx) =>
        tx.execute(
          sql`INSERT INTO pgboss.job_common (name, data, policy, start_after, keep_until)
              VALUES (${COLA_EXCLUSIVA}, ${JSON.stringify({ tiendaId: T2.id })}::jsonb, 'exclusive', 'infinity', 'infinity')
              ON CONFLICT DO NOTHING`,
        ),
      );
      const id = await enTienda(ctx(T1.id), (tx) =>
        boss!.send(COLA_EXCLUSIVA, { tiendaId: T1.id }, { db: dbParaBoss(tx) }),
      );
      expect(id, 'el send de T1 se descartó por un trabajo de T2').not.toBeNull();
    });

    // Hallazgo B-2 (baja): oráculo de existencia entre tiendas. Los índices únicos de pg-boss se comprueban sin RLS:
    // si T2 inserta con la `singleton_key` de un trabajo pendiente de T1 en una cola `short`, recibe 23505 (o `null`
    // con `send`), y con una clave libre, éxito; así sabe qué trabajos tiene encolados otra tienda. Causa raíz: la
    // `singleton_key` y la `policy` las escribe la tienda (cola/0002) en un espacio de claves compartido por todas
    // las tiendas; debería ir prefijada por la tienda o no ser escribible.
    it('T2 no distingue si T1 tiene un trabajo pendiente con una clave dada', async () => {
      const claveDeT1 = 'pedido-0192f0a0-0000-7000-8000-0000000000d1';
      const claveLibre = 'pedido-0192f0a0-0000-7000-8000-0000000000d2';
      await enTienda(ctx(T1.id), (tx) =>
        boss!.send(COLA_CORTA, { tiendaId: T1.id }, { db: dbParaBoss(tx), singletonKey: claveDeT1 }),
      );
      const sondear = (clave: string) =>
        enTienda(ctx(T2.id), (tx) =>
          tx.execute(
            sql`INSERT INTO pgboss.job_common (name, data, singleton_key, policy)
                VALUES (${COLA_CORTA}, ${JSON.stringify({ tiendaId: T2.id })}::jsonb, ${clave}, 'short')`,
          ),
        ).then(
          () => 'ok',
          (e: unknown) => codigoPg(e) ?? 'error',
        );
      const ocupada = await sondear(claveDeT1);
      const libre = await sondear(claveLibre);
      expect(ocupada, 'la respuesta revela el trabajo de T1').toBe(libre);
    });
  });

  describe('objetos propios y transacción', () => {
    it('app_tienda y app_plataforma no crean objetos en public, publico, pgboss, drizzle ni temporales: 42501', async () => {
      const intentos = [
        sql`CREATE TABLE public.adv2_espia (id int)`,
        sql`CREATE TABLE publico.adv2_espia (id int)`,
        sql`CREATE TABLE pgboss.adv2_espia (id int)`,
        sql`CREATE TABLE drizzle.adv2_espia (id int)`,
        sql`CREATE TEMP TABLE adv2_espia (id int)`,
        sql`CREATE SCHEMA adv2_espia`,
        sql`CREATE FUNCTION public.adv2_espia() RETURNS int LANGUAGE sql AS 'select 1'`,
        sql`CREATE VIEW pgboss.adv2_espia AS SELECT 1`,
      ];
      for (const intento of intentos) {
        const t = await fallo(enTienda(ctx(T2.id), (tx) => tx.execute(intento)));
        expect(codigoPg(t), `app_tienda: ${String(t)}`).toBe('42501');
        const p = await fallo(enPlataforma(crearContextoPlataforma('adversario'), (tx) => tx.execute(intento)));
        expect(codigoPg(p), `app_plataforma: ${String(p)}`).toBe('42501');
      }
    });

    // Hallazgo B-3 (media): un `COMMIT` escrito dentro de la función confirma lo hecho hasta ahí; si la función
    // luego falla (o la comprobación de antes del COMMIT lanza `ContextoAlterado`), el envoltorio «revierte» una
    // transacción que ya no existe y la escritura queda. Rompe CA-8 («un error dentro de un envoltorio revierte
    // todo») y anula la red de seguridad de `ContextoAlterado`. Causa raíz: `ClienteProtegido.query` deja pasar
    // cualquier texto mientras el estado es `abierto` (envoltorios.ts); ni semgrep ni el envoltorio vigilan
    // `COMMIT`/`ROLLBACK`/`END`/`PREPARE TRANSACTION` dentro de `fn`.
    it('un COMMIT dentro de la función no deja escrito nada si la función falla después', async () => {
      const e = await fallo(
        enTienda(ctx(T2.id), async (tx) => {
          await tx.execute(
            sql`INSERT INTO public.notas_prueba (id, tienda_id, texto) VALUES (${NOTA_NUEVA}, ${T2.id}, 'nota de prueba tres')`,
          );
          await tx.execute(sql`COMMIT`);
          throw new Error('falla después de escribir');
        }),
      );
      expect(e).toBeInstanceOf(Error);
      expect((await notasComoAdmin()).map((n) => n.id)).toEqual([NOTA_T1.id, NOTA_T2.id]);
    });

    // Hallazgo B-4 (media, corregido en T17b): dentro de `enTienda(T2)` se cambiaba de tienda o de rol con formas que
    // Postgres y Drizzle aceptan y que `sesion-solo-en-envoltorios` no ve (`sql.identifier('set_config')`,
    // `U&"set\\005fconfig"`, `SET ${sql.raw('ROLE')}`). Ahora la guarda de `ClienteProtegido.query` mira el SQL final:
    // la sentencia no llega a Postgres y el envoltorio lanza `ContextoAlterado` con mensaje fijo. Cada forma va por
    // separado: la primera que se cuele y devuelva datos de T1 falla la prueba.
    const FORMAS_DE_CAMBIAR_SESION: [string, (tx: Tx) => Promise<unknown>][] = [
      ['sql.identifier("set_config")', (tx) => tx.execute(sql`SELECT ${sql.identifier('set_config')}('app.tienda_id', ${T1.id}, true)`)],
      ['U&"set\\005fconfig"', (tx) => tx.execute(sql`SELECT U&"set\\005fconfig"('app.tienda_id', ${T1.id}, true)`)],
      ['SET ROLE app_plataforma', (tx) => tx.execute(sql`SET ROLE app_plataforma`)],
      ["SET ${sql.raw('ROLE')}", (tx) => tx.execute(sql`SET ${sql.raw('ROLE')} app_plataforma`)],
    ];
    it.each(FORMAS_DE_CAMBIAR_SESION)('T2 no lee la nota de T1 con %s: ContextoAlterado y ningún dato ajeno', async (_nombre, intento) => {
      const vistos: string[] = [];
      const e = await fallo(
        enTienda(ctx(T2.id), async (tx) => {
          await intento(tx);
          vistos.push(...(await filas<{ texto: string }>(tx, sql`SELECT texto FROM public.notas_prueba`)).map((f) => f.texto));
          return vistos;
        }),
      );
      expect(esSesionAlterada(e), String(e)).toBe(true);
      expect(vistos.filter((t) => t !== NOTA_T2.texto), 'T2 leyó datos de T1').toEqual([]);
      expect(String(e)).not.toContain(T1.id);
    });

    it('T2 no lee la nota de T1 con las formas de cambiar de tienda o de rol encadenadas (B-4 original)', async () => {
      const vistos: string[] = [];
      const e = await fallo(
        enTienda(ctx(T2.id), async (tx) => {
          await tx.execute(sql`SELECT ${sql.identifier('set_config')}('app.tienda_id', ${T1.id}, true)`);
          vistos.push(...(await filas<{ texto: string }>(tx, sql`SELECT texto FROM public.notas_prueba`)).map((f) => f.texto));
          await tx.execute(sql`SELECT U&"set\\005fconfig"('app.tienda_id', ${T2.id}, true)`);
          await tx.execute(sql`SET ROLE app_plataforma`);
          vistos.push(...(await filas<{ texto: string }>(tx, sql`SELECT texto FROM public.notas_prueba`)).map((f) => f.texto));
          await tx.execute(sql`SET ${sql.raw('ROLE')} app_tienda`);
          return vistos;
        }),
      );
      expect(esSesionAlterada(e), String(e)).toBe(true);
      expect(vistos.filter((t) => t !== NOTA_T2.texto), 'T2 leyó datos de T1').toEqual([]);
    });
  });

  it('control: tras toda la ronda las notas siguen siendo exactamente las sembradas', async () => {
    expect((await notasComoAdmin()).map((n) => n.id)).toEqual([NOTA_T1.id, NOTA_T2.id]);
  });
});
