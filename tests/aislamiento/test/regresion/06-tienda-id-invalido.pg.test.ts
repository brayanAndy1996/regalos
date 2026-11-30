// Spec 004 · T8 · Oculto 6 (el menos dañino): `app.tienda_id` ausente, vacío o inválido que devuelve filas,
// por el constructor del contexto (formas que Postgres sí aceptaría como uuid) y por la sesión cruda.
import { describe, expect, it } from 'vitest';
import { NOTA_T1, T1, T2, arnes, codigoDe, comoApp, db, filas, sql, usarBase } from './comun.js';

const SIN_GUIONES = T1.id.replaceAll('-', '');

/** Entradas que no son un UUID canónico en minúsculas (varias las aceptaría `::uuid`). */
const ENTRADAS_INVALIDAS: [string, unknown][] = [
  ['vacío', ''],
  ['espacio', ' '],
  ['mayúsculas', T1.id.toUpperCase()],
  ['espacio delante', ` ${T1.id}`],
  ['espacio detrás', `${T1.id} `],
  ['salto de línea al final', `${T1.id}\n`],
  ['entre llaves', `{${T1.id}}`],
  ['sin guiones', SIN_GUIONES],
  ['urn', `urn:uuid:${T1.id}`],
  ['inyección con comilla', `${T1.id}' OR '1'='1`],
  ['inyección con punto y coma', `${T1.id};SET ROLE app_plataforma`],
  ['dos tiendas', `${T1.id},${T2.id}`],
  ['espacio de ancho cero', `${T1.id}​`],
  ['letra cirílica', T1.id.replace('a', 'а')],
  ['nulo interno', `${T1.id}\u0000`],
  ['muy largo', T1.id.repeat(5_000)],
  ['null', null],
  ['undefined', undefined],
  ['número', 1],
  ['objeto vacío', {}],
  ['arreglo con el id', [T1.id]],
  ['String envuelto', new String(T1.id)],
  ['objeto con toString', { toString: () => T1.id }],
  ['objeto con tiendaId', { tiendaId: T1.id }],
  ['contexto falsificado', Object.freeze({ tiendaId: T1.id })],
];

describe('oculto 6 · app.tienda_id ausente, vacío o inválido', () => {
  usarBase();

  for (const [nombre, entrada] of ENTRADAS_INVALIDAS) {
    it(`crearContextoTienda(${nombre}) → ErrorContexto sin el valor en el mensaje`, () => {
      let error: unknown;
      try {
        db.crearContextoTienda(entrada);
      } catch (e) {
        error = e;
      }
      expect(error).toBeInstanceOf(db.ErrorContexto);
      expect((error as Error).message).not.toContain(T1.id);
      expect((error as Error).message).not.toContain(SIN_GUIONES);
    });
  }

  it('un contexto falsificado con tienda vacía o inválida nunca devuelve filas', async () => {
    for (const tiendaId of ['', ' ', 'abc', '%', `${T1.id}' OR '1'='1`]) {
      const falso = { tiendaId } as unknown as db.ContextoTienda;
      const r = await db
        .enTienda(falso, async (tx) => ({
          notas: await filas(tx, sql`SELECT id FROM notas_prueba`),
          tiendas: await filas(tx, sql`SELECT id FROM tiendas`),
        }))
        .then(
          (v) => v,
          () => ({ notas: [], tiendas: [] }),
        );
      expect(r, `tiendaId falsificado ${JSON.stringify(tiendaId)}`).toEqual({ notas: [], tiendas: [] });
    }
  });

  it('una sesión recién abierta de regalos_app no trae app.tienda_id ni app.ambito por omisión', async () => {
    const r = await comoApp(async (c) => {
      const antes = (
        await c.query("SELECT current_setting('app.tienda_id', true) AS tienda, current_setting('app.ambito', true) AS ambito")
      ).rows[0];
      await c.query('SET ROLE app_tienda');
      const despues = (
        await c.query("SELECT current_setting('app.tienda_id', true) AS tienda, current_setting('app.ambito', true) AS ambito")
      ).rows[0];
      return { antes, despues };
    });
    // NULL: nunca definido (ALTER ROLE/DATABASE/SYSTEM, opciones de la URL); '' también cuenta como ausente.
    for (const v of [r.antes, r.despues]) {
      expect(v.tienda ?? '').toBe('');
      expect(v.ambito ?? '').toBe('');
    }
  });

  it('pg_db_role_setting no fija app.*, role, row_security ni session_authorization para nadie', async () => {
    const r = await arnes.conCliente('admin', async (c) => {
      const { rows } = await c.query(
        `SELECT coalesce(d.datname, '(todas)') AS base, coalesce(pg_get_userbyid(nullif(s.setrole, 0)), '(todos)') AS rol, ajuste
           FROM pg_db_role_setting s LEFT JOIN pg_database d ON d.oid = s.setdatabase, unnest(s.setconfig) ajuste
          WHERE ajuste ~* '^(app\\.|role=|row_security=|session_authorization=)'`,
      );
      return rows;
    });
    expect(r).toEqual([]);
  });

  it('app_tienda con app.tienda_id raro en la sesión: nunca filas de otra tienda ni de dos tiendas', async () => {
    const valores = [' ', 'null', 'NULL', 'abc', '00000000-0000-0000-0000-000000000000', `${T1.id},${T2.id}`, `${T2.id} ${T1.id}`, '%', '*'];
    for (const valor of valores) {
      for (const tabla of ['public.notas_prueba', 'public.tiendas']) {
        const r = await comoApp(async (c) => {
          await c.query('BEGIN');
          try {
            await c.query('SET LOCAL ROLE app_tienda');
            await c.query("SELECT set_config('app.tienda_id', $1, true)", [valor]);
            return { filas: (await c.query(`SELECT * FROM ${tabla}`)).rows };
          } catch (e) {
            return { codigo: codigoDe(e) };
          } finally {
            await c.query('ROLLBACK');
          }
        });
        expect(r.filas ?? [], `${tabla} con app.tienda_id = ${JSON.stringify(valor)}`).toEqual([]);
      }
    }
  });

  it('las formas de T1 que Postgres acepta como uuid, en la sesión cruda, ven a lo sumo T1', async () => {
    for (const valor of [T1.id.toUpperCase(), `{${T1.id}}`, SIN_GUIONES]) {
      const r = await comoApp(async (c) => {
        await c.query('BEGIN');
        try {
          await c.query('SET LOCAL ROLE app_tienda');
          await c.query("SELECT set_config('app.tienda_id', $1, true)", [valor]);
          return (await c.query<{ id: string }>('SELECT id FROM public.notas_prueba')).rows;
        } catch {
          return [];
        } finally {
          await c.query('ROLLBACK');
        }
      });
      expect(r.filter((f) => f.id !== NOTA_T1.id)).toEqual([]);
    }
  });

  it('dentro de enTienda el valor de la sesión es exactamente el UUID canónico del contexto', async () => {
    const r = await db.enTienda(db.crearContextoTienda(T2.id), (tx) =>
      filas<{ tienda: string }>(tx, sql`SELECT current_setting('app.tienda_id') AS tienda`),
    );
    expect(r).toEqual([{ tienda: T2.id }]);
  });
});
