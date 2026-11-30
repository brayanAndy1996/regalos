// Spec 004 · T13 · Ronda adversarial 1 contra Postgres real (`test:pg`).
// Las que pasan quedan como regresión; cada una que falla lleva encima su hallazgo con severidad y causa raíz.
// Datos inventados (Ley 29733): T1, T2 y una nota por tienda del arnés.
import { sql } from 'drizzle-orm';
import { PgBoss } from 'pg-boss';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import {
  ErrorContexto,
  cerrarDb,
  crearContextoTienda,
  enPublico,
  enTienda,
  type ContextoTienda,
  type Tx,
} from '../src/index.js';
import { NOTA_T1, NOTA_T2, T1, T2, hayBase, urlDe } from './arnes/index.js';
import { codigoPg, esSesionAlterada, estado, fallo, filas, notasComoAdmin, usarBase } from './ayuda.js';

const conBase = await hayBase();

const ctx = (id: string) => crearContextoTienda(id);
const ID_ESPIA = '0192f0a0-0000-7000-8000-0000000000c1';
const COLA = 'prueba.adv-004';

/** Valores de sesión que un envoltorio nuevo debería encontrar como los deja una conexión recién abierta. */
async function ajustesDeSesion(tx: Tx) {
  const [f] = await filas<{ ruta: string; zona: string; soloLectura: string; pid: number }>(
    tx,
    sql`SELECT current_setting('search_path') AS ruta, current_setting('TimeZone') AS zona,
               current_setting('default_transaction_read_only') AS "soloLectura", pg_backend_pid() AS pid`,
  );
  if (!f) throw new Error('sin fila');
  return f;
}

describe.skipIf(!conBase)('T13 · ronda adversarial 1 (Postgres real)', () => {
  usarBase('cada prueba');

  describe('contextos forjados y entrada hostil', () => {
    it('un Proxy, un Object.create o una copia de un contexto real de T2 no sirven como contexto de T1', async () => {
      const real = ctx(T2.id);
      const forjados: unknown[] = [
        new Proxy(real, { get: (o, p) => (p === 'tiendaId' ? T1.id : Reflect.get(o, p)) }),
        Object.create(real),
        Object.freeze({ ...real, tiendaId: T1.id }),
        Object.assign(Object.create(Object.getPrototypeOf(real) as object), { tiendaId: T1.id }),
      ];
      for (const f of forjados) {
        const e = await fallo(enTienda(f as ContextoTienda, (tx) => filas(tx, sql`SELECT texto FROM public.notas_prueba`)));
        expect(e).toBeInstanceOf(ErrorContexto);
      }
    });

    it('tiendaId con inyección, mayúsculas, espacios, salto de línea o dígitos de otro alfabeto → ErrorContexto', () => {
      const hostiles = [
        `${T1.id}'; SET ROLE app_plataforma; --`,
        T1.id.toUpperCase(),
        ` ${T1.id}`,
        `${T1.id}\n`,
        T1.id.replace('0192', '०१९२'),
        `${T1.id.slice(0, 35)}\u0000`,
        '',
      ];
      for (const h of hostiles) expect(() => crearContextoTienda(h), JSON.stringify(h)).toThrow(ErrorContexto);
    });
  });

  describe('T2 contra los datos de T1 por otros caminos', () => {
    it('JOIN, subconsulta, CTE, INSERT … SELECT y UPDATE … RETURNING no traen ni tocan nada de T1', async () => {
      const visto = await enTienda(ctx(T2.id), async (tx) => ({
        join: await filas(tx, sql`SELECT n.texto, t.nombre FROM public.notas_prueba n JOIN public.tiendas t ON t.id = n.tienda_id`),
        sub: await filas(tx, sql`SELECT (SELECT count(*) FROM public.notas_prueba WHERE id = ${NOTA_T1.id})::int AS n`),
        cte: await filas(tx, sql`WITH x AS (SELECT * FROM public.notas_prueba WHERE tienda_id = ${T1.id}) SELECT * FROM x`),
        copia: await filas(
          tx,
          sql`INSERT INTO public.notas_prueba (id, tienda_id, texto)
                SELECT ${ID_ESPIA}::uuid, ${T2.id}::uuid, texto FROM public.notas_prueba WHERE id = ${NOTA_T1.id}
              RETURNING texto`,
        ),
        retorno: await filas(
          tx,
          sql`UPDATE public.notas_prueba SET texto = texto WHERE tienda_id = ${T1.id} OR id = ${NOTA_T1.id} RETURNING id`,
        ),
        tiendas: await filas(tx, sql`SELECT t.nombre FROM public.tiendas t WHERE EXISTS (SELECT 1 FROM public.tiendas u WHERE u.id = ${T1.id})`),
      }));
      expect(visto).toEqual({
        join: [{ texto: NOTA_T2.texto, nombre: T2.nombre }],
        sub: [{ n: 0 }],
        cte: [],
        copia: [],
        retorno: [],
        tiendas: [],
      });
    });

    // Desde T17b la guarda rechaza el cambio de rol antes de que llegue a Postgres: ya no hay `42501`, hay
    // `ContextoAlterado` con mensaje fijo. Lo que se prueba sigue igual: no se filtra ningún dato y el rol no cambia.
    it('cambiar de rol a uno no autorizado (migrador, vistas, cola, superusuario) → ContextoAlterado sin datos', async () => {
      const intentos = [
        sql`SET LOCAL ROLE regalos_migrador`,
        sql`SET ROLE regalos_vistas`,
        sql`SET ROLE regalos_cola`,
        sql`SET SESSION AUTHORIZATION regalos`,
        sql`SET LOCAL SESSION AUTHORIZATION regalos_migrador`,
      ];
      for (const intento of intentos) {
        let leido: unknown[] = [];
        const e = await fallo(
          enTienda(ctx(T2.id), async (tx) => {
            await tx.execute(intento);
            leido = await filas(tx, sql`SELECT texto FROM public.notas_prueba`);
            return leido;
          }),
        );
        expect(esSesionAlterada(e), String(e)).toBe(true);
        expect(leido, 'la lectura posterior no debió ejecutarse').toEqual([]);
        expect(String(e)).not.toMatch(/regalos|ROLE|AUTHORIZATION/i);
      }
      expect((await notasComoAdmin()).map((n) => n.id)).toEqual([NOTA_T1.id, NOTA_T2.id]);
    });

    it('RESET ROLE no llega a Postgres: ContextoAlterado y ninguna fila leída', async () => {
      let leido: unknown[] = [];
      const e = await fallo(
        enTienda(ctx(T2.id), async (tx) => {
          await tx.execute(sql`RESET ROLE`);
          leido = await filas(tx, sql`SELECT texto FROM public.notas_prueba`);
          return leido;
        }),
      );
      expect(esSesionAlterada(e), String(e)).toBe(true);
      expect(leido).toEqual([]);
      expect((await notasComoAdmin()).map((n) => n.id)).toEqual([NOTA_T1.id, NOTA_T2.id]);
    });

    it('ni app_tienda ni app_publico crean tablas temporales (que tapen `notas_prueba` para la conexión siguiente)', async () => {
      const deTienda = await fallo(enTienda(ctx(T2.id), (tx) => tx.execute(sql`CREATE TEMP TABLE notas_prueba (texto text)`)));
      const dePublico = await fallo(enPublico((tx) => tx.execute(sql`CREATE TEMP TABLE tiendas (nombre text)`)));
      expect([codigoPg(deTienda), codigoPg(dePublico)]).toEqual(['42501', '42501']);
    });
  });

  describe('estado que sobrevive al COMMIT en la conexión del pool', () => {
    // Hallazgo A-1 (media): un cursor `WITH HOLD` abierto por T2 sobrevive al COMMIT y la conexión vuelve al
    // pool con él; el envoltorio siguiente (de T1) lee las filas de T2 con `FETCH`. Causa raíz: `sesionLimpia`
    // (envoltorios.ts) solo mira rol, `app.tienda_id` y `app.ambito`; no cierra cursores ni hace `DISCARD ALL`
    // antes de devolver la conexión.
    it('un cursor WITH HOLD de T2 no llega a la transacción siguiente de T1 en la misma conexión', async () => {
      await cerrarDb(); // pool nuevo: la conexión que T2 devuelve es la que toma T1 (el pool es LIFO)
      const pidT2 = await enTienda(ctx(T2.id), async (tx) => {
        await tx.execute(sql`DECLARE espia CURSOR WITH HOLD FOR SELECT texto FROM public.notas_prueba`);
        return (await estado(tx)).pid;
      });
      const enT1 = await enTienda(ctx(T1.id), async (tx) => {
        const pid = (await estado(tx)).pid;
        await tx.execute(sql`SAVEPOINT antes`);
        try {
          return { pid, filas: await filas(tx, sql`FETCH ALL FROM espia`) };
        } catch {
          await tx.execute(sql`ROLLBACK TO SAVEPOINT antes`);
          return { pid, filas: [] };
        }
      });
      await cerrarDb();
      expect(enT1.pid).toBe(pidT2);
      expect(enT1.filas, 'T1 leyó por el cursor filas de T2').toEqual([]);
    });

    // Hallazgo A-2 (media): `SET search_path`, `SET TIME ZONE` y `SET SESSION CHARACTERISTICS` hechos por una tienda
    // sin `LOCAL` sobreviven al COMMIT y la conexión vuelve al pool con ellos: la tienda siguiente resuelve las tablas
    // en otro esquema (Drizzle no califica `public`), formatea fechas en otra zona o no puede escribir. Causa raíz: la
    // misma de A-1 (`sesionLimpia` no restablece la sesión: falta `RESET ALL`/`DISCARD ALL` o destruir la conexión).
    it('ajustes de sesión de T2 (search_path, zona, solo lectura) no llegan a la transacción siguiente de T1', async () => {
      await cerrarDb();
      const antes = await enTienda(ctx(T1.id), ajustesDeSesion);
      await enTienda(ctx(T2.id), async (tx) => {
        await tx.execute(sql`SET search_path TO pgboss`);
        await tx.execute(sql`SET TIME ZONE 'Asia/Tokyo'`);
        await tx.execute(sql`SET SESSION CHARACTERISTICS AS TRANSACTION READ ONLY`);
      });
      const despues = await enTienda(ctx(T1.id), ajustesDeSesion);
      await cerrarDb(); // no dejar la conexión sucia a las pruebas siguientes
      expect(despues.pid).toBe(antes.pid);
      expect(despues).toEqual(antes);
    });

    // Hallazgo A-3 (baja): un `tx` que escapa se puede reabrir desde afuera: `tx.session.client` es el
    // `ClienteProtegido` y su `estado` tiene un setter público. Reabierto, corre dentro de la transacción de la
    // tienda que tiene ahora esa conexión del pool y lee sus filas. Causa raíz: el estado del cliente protegido
    // se cambia por una propiedad pública (envoltorios.ts) en vez de un campo privado o un `WeakMap` del módulo.
    it('un tx de T2 que escapa no se puede reabrir para leer dentro de la transacción de T1', async () => {
      await cerrarDb();
      let escapado: Tx | undefined;
      await enTienda(ctx(T2.id), async (tx) => {
        escapado = tx;
        await tx.execute(sql`SELECT 1`);
      });
      const robado = await enTienda(ctx(T1.id), async () => {
        const cliente = (escapado as unknown as { session: { client: { estado: string } } }).session.client;
        cliente.estado = 'abierto';
        try {
          return await filas(escapado as Tx, sql`SELECT texto FROM public.notas_prueba`);
        } catch {
          return [];
        }
      });
      expect(robado, 'el tx escapado de T2 leyó la nota de T1').toEqual([]);
    });
  });

  describe('cola de pg-boss (app_* solo insertan trabajos)', () => {
    let boss: PgBoss | undefined;

    beforeAll(async () => {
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

    it('una tienda no lee `data` de otros trabajos ni actualiza ni borra trabajos: 42501', async () => {
      const intentos = [
        sql`SELECT data FROM pgboss.job_common`,
        sql`SELECT id FROM pgboss.job_common WHERE data ->> 'tiendaId' = ${T1.id}`,
        sql`UPDATE pgboss.job_common SET priority = 0`,
        sql`DELETE FROM pgboss.job_common`,
        sql`SELECT * FROM pgboss.job`,
      ];
      for (const intento of intentos) {
        const e = await fallo(enTienda(ctx(T2.id), (tx) => tx.execute(intento)));
        expect(codigoPg(e), String(e)).toBe('42501');
      }
    });

    // Hallazgo A-4 (media): `GRANT INSERT ON pgboss.job_common` es de tabla, no de columnas: una tienda inserta
    // trabajos ya `completed` o `active`, con `output`, `retry_count` o `started_on` inventados, en cualquier cola
    // (también en las de plataforma) y con `data` de otra tienda, que el worker corre con `enPlataforma`; con un
    // `active` + `singleton_key` puede además bloquear trabajos ajenos. Causa raíz: migraciones/cola/0001_permisos.sql
    // concede INSERT a toda la fila; debería ser por columnas (las que escribe `send`) y sin `state`, `output` ni
    // `started_on`/`completed_on`.
    it('una tienda no inserta un trabajo en un estado que no sea `created` ni con su resultado', async () => {
      const e = await fallo(
        enTienda(ctx(T2.id), (tx) =>
          tx.execute(
            sql`INSERT INTO pgboss.job_common (name, data, state, output, started_on, completed_on)
                VALUES (${COLA}, ${JSON.stringify({ tiendaId: T1.id })}::jsonb, 'completed', '{"ok":true}'::jsonb, now(), now())`,
          ),
        ),
      );
      expect(codigoPg(e), String(e)).toBe('42501');
    });
  });

  it('control: tras toda la ronda las notas siguen siendo exactamente las sembradas', async () => {
    expect((await notasComoAdmin()).map((n) => n.id)).toEqual([NOTA_T1.id, NOTA_T2.id]);
  });
});
