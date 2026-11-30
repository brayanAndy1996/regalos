// Spec 004 · T19a · `comprobarSesion` alcanzada con funciones de la base y supuestos de lectura del SQL.
// (1) Una función de la base que cambia rol, tienda o ámbito por dentro no pasa por la guarda (esta solo ve su nombre):
//     la frena la comprobación antes del COMMIT. (2) La guarda debe vedar `SET client_encoding` y `SET NAMES` (cambian
//     cómo Postgres lee el texto que ya fichó): estas pruebas están en rojo hasta T19b. (3) `standard_conforming_strings`
//     es `on` para la aplicación. Datos inventados (Ley 29733): T1, T2 y una nota por tienda del arnés.
import { sql } from 'drizzle-orm';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import type pg from 'pg';
import { crearContextoPlataforma, crearContextoTienda, enPlataforma, enPublico, enTienda, type Tx } from '../src/index.js';
import { NOTA_T1, NOTA_T2, T1, T2, comprobarConexion, comprobarDestino, conCliente, configPruebas, hayBase } from './arnes/index.js';
import { MENSAJE_SESION_ALTERADA, NOTA_NUEVA, esSesionAlterada, estado, fallo, filas, notasComoAdmin, usarBase } from './ayuda.js';

const conBase = await hayBase();

/** Funciones del fixture: creadas y borradas por el admin dentro de la prueba, con `EXECUTE` solo para los `app_*`. */
const FUNCIONES = ['t19a_cambia_rol', 't19a_cambia_tienda', 't19a_cambia_ambito'] as const;
type Funcion = (typeof FUNCIONES)[number];

const CREAR_FUNCIONES = `
CREATE FUNCTION public.t19a_cambia_rol(valor text) RETURNS text LANGUAGE sql AS $f$ SELECT set_config('role', valor, true) $f$;
CREATE FUNCTION public.t19a_cambia_tienda(valor text) RETURNS text LANGUAGE sql AS $f$ SELECT set_config('app.tienda_id', valor, true) $f$;
CREATE FUNCTION public.t19a_cambia_ambito(valor text) RETURNS text LANGUAGE sql AS $f$ SELECT set_config('app.ambito', valor, true) $f$;
${FUNCIONES.map((f) => `REVOKE ALL ON FUNCTION public.${f}(text) FROM PUBLIC;\nGRANT EXECUTE ON FUNCTION public.${f}(text) TO app_tienda, app_plataforma, app_publico;`).join('\n')}
`;

const BORRAR_FUNCIONES = FUNCIONES.map((f) => `DROP FUNCTION IF EXISTS public.${f}(text);`).join('\n');

/** Corre `fn` como admin de pruebas (mismas guardas H-28 que la semilla). */
async function comoAdmin<T>(operacion: string, fn: (c: pg.Client) => Promise<T>): Promise<T> {
  const { entorno, admin } = configPruebas();
  comprobarDestino(operacion, entorno, admin, 'admin');
  return conCliente({ url: admin }, async (c) => {
    await comprobarConexion(operacion, c, 'admin');
    return fn(c);
  });
}

const ctxTienda = () => crearContextoTienda(T2.id);
const ctxPlataforma = () => crearContextoPlataforma('pruebas-db');

interface Caso {
  nombre: string;
  correr: <T>(fn: (tx: Tx) => Promise<T>) => Promise<T>;
  /** Si el rol del envoltorio puede escribir en `notas_prueba` (para probar que nada se confirma). */
  escribe: boolean;
  /** Cada alteración: qué función llamar y con qué valor (distinto de lo que fijó el envoltorio). */
  alteraciones: [string, Funcion, string][];
}

const CASOS: Caso[] = [
  {
    nombre: 'enTienda(T2)',
    correr: (fn) => enTienda(ctxTienda(), fn),
    escribe: true,
    alteraciones: [
      ['rol → app_plataforma', 't19a_cambia_rol', 'app_plataforma'],
      ['rol → app_publico', 't19a_cambia_rol', 'app_publico'],
      ['rol → none (vuelve a regalos_app)', 't19a_cambia_rol', 'none'],
      ['tienda → T1', 't19a_cambia_tienda', T1.id],
      ['tienda → vacía', 't19a_cambia_tienda', ''],
      ['ámbito → plataforma', 't19a_cambia_ambito', 'plataforma'],
      ['ámbito → vacío', 't19a_cambia_ambito', ''],
    ],
  },
  {
    nombre: 'enPlataforma',
    correr: (fn) => enPlataforma(ctxPlataforma(), fn),
    escribe: true,
    alteraciones: [
      ['rol → app_tienda', 't19a_cambia_rol', 'app_tienda'],
      ['rol → none (vuelve a regalos_app)', 't19a_cambia_rol', 'none'],
      ['tienda → T1', 't19a_cambia_tienda', T1.id],
      ['ámbito → tienda', 't19a_cambia_ambito', 'tienda'],
      ['ámbito → vacío', 't19a_cambia_ambito', ''],
    ],
  },
  {
    nombre: 'enPublico',
    correr: (fn) => enPublico(fn),
    escribe: false,
    alteraciones: [
      ['rol → app_tienda', 't19a_cambia_rol', 'app_tienda'],
      ['rol → app_plataforma', 't19a_cambia_rol', 'app_plataforma'],
      ['rol → none (vuelve a regalos_app)', 't19a_cambia_rol', 'none'],
      ['tienda → T1', 't19a_cambia_tienda', T1.id],
      ['ámbito → plataforma', 't19a_cambia_ambito', 'plataforma'],
      ['ámbito → vacío', 't19a_cambia_ambito', ''],
    ],
  },
];

async function backendVivo(pid: number): Promise<boolean> {
  return comoAdmin('consultar pg_stat_activity', async (c) => {
    const { rows } = await c.query<{ n: number }>('SELECT count(*)::int AS n FROM pg_stat_activity WHERE pid = $1', [pid]);
    return (rows[0]?.n ?? 0) > 0;
  });
}

describe.skipIf(!conBase)('T19a · comprobarSesion con funciones de la base (Postgres real)', () => {
  usarBase('una vez');

  beforeAll(async () => {
    await comoAdmin('crear las funciones del fixture de T19a', async (c) => {
      await c.query(BORRAR_FUNCIONES);
      await c.query(CREAR_FUNCIONES);
    });
  });

  afterAll(async () => {
    await comoAdmin('borrar las funciones del fixture de T19a', (c) => c.query(BORRAR_FUNCIONES));
  });

  for (const caso of CASOS) {
    describe(caso.nombre, () => {
      it.each(caso.alteraciones)(
        '%s sin restaurar → ContextoAlterado de mensaje fijo, nada confirmado y conexión destruida',
        async (_nombre, funcion, valor) => {
          let pid = 0;
          let llego = false;
          const e = await fallo(
            caso.correr(async (tx) => {
              pid = (await estado(tx)).pid;
              if (caso.escribe) {
                await tx.execute(
                  sql`INSERT INTO public.notas_prueba (id, tienda_id, texto) VALUES (${NOTA_NUEVA}, ${T2.id}, 'nota que no debe quedar')`,
                );
              }
              await tx.execute(sql`SELECT ${sql.raw(`public.${funcion}`)}(${valor})`);
              llego = true; // la guarda no vio nada: solo el nombre de la función
              return 'siguió';
            }),
          );
          expect(llego, 'la función de la base no llegó a correr: la guarda la rechazó antes').toBe(true);
          expect(esSesionAlterada(e), String(e)).toBe(true);
          expect((e as Error).message).toBe(MENSAJE_SESION_ALTERADA);
          const texto = JSON.stringify(e, Object.getOwnPropertyNames(e as object)) + String(e);
          expect(texto).not.toContain(T1.id);
          expect(texto).not.toContain(T2.id);
          expect(texto).not.toContain(valor === '' ? '\u0000' : valor);
          // nada confirmado: ni la nota insertada antes ni cambio alguno
          expect((await notasComoAdmin()).map((n) => n.id)).toEqual([NOTA_T1.id, NOTA_T2.id]);
          // la conexión no vuelve al pool: su backend termina
          await vi.waitFor(async () => expect(await backendVivo(pid), `el backend ${pid} sigue vivo`).toBe(false), {
            timeout: 5_000,
            interval: 100,
          });
        },
      );
    });
  }

  it('la conexión destruida no contamina: el envoltorio siguiente, de otra tienda, ve su sesión limpia', async () => {
    await fallo(
      enTienda(ctxTienda(), (tx) => tx.execute(sql`SELECT public.t19a_cambia_tienda(${T1.id})`)),
    );
    const vista = await enTienda(crearContextoTienda(T1.id), async (tx) => ({
      yo: await estado(tx),
      notas: await filas<{ texto: string }>(tx, sql`SELECT texto FROM public.notas_prueba`),
    }));
    expect([vista.yo.usuario, vista.yo.tienda, vista.yo.ambito]).toEqual(['app_tienda', T1.id, 'tienda']);
    expect(vista.notas.map((n) => n.texto)).toEqual([NOTA_T1.texto]);
  });

  it('la función que no toca la sesión se confirma (control: la comprobación no rechaza todo)', async () => {
    const igual = await enTienda(ctxTienda(), async (tx) => {
      await tx.execute(sql`SELECT public.t19a_cambia_tienda(${T2.id})`); // deja lo mismo que fijó el envoltorio
      return estado(tx);
    });
    expect([igual.usuario, igual.tienda, igual.ambito]).toEqual(['app_tienda', T2.id, 'tienda']);
  });
});

/** SQL que cambia cómo Postgres lee el texto que la guarda ya fichó: debe rechazarse antes de llegar a la base. */
const VEDADAS_LECTURA: Record<string, string[]> = {
  'SET client_encoding y variantes': [
    "SET client_encoding = 'LATIN1'",
    "SET client_encoding TO 'SJIS'",
    'SET client_encoding TO latin1',
    'set client_encoding to utf8',
    'SET LOCAL client_encoding = latin1',
    'SET SESSION client_encoding = utf8',
    `SET "client_encoding" TO 'LATIN1'`,
    `SET LOCAL "CLIENT_ENCODING" = 'LATIN1'`,
    'SET\n\tclient_encoding = latin1',
    'SET /* c */ client_encoding = latin1',
    '-- c\nSET client_encoding = latin1',
    'SET U&"client\\005fencoding" = latin1',
    'SELECT 1; SET client_encoding = latin1',
    'SET client_encoding TO DEFAULT',
  ],
  'SET NAMES y variantes': [
    'SET NAMES latin1',
    "SET NAMES 'LATIN1'",
    'set names utf8',
    'SET LOCAL NAMES latin1',
    'SET SESSION NAMES latin1',
    'SET NAMES',
    'SET\nNAMES latin1',
    'SET /* c */ NAMES latin1',
    '-- c\nSET NAMES latin1',
    'SELECT 1; SET NAMES latin1',
    'SELECT 1;SET LOCAL NAMES latin1',
    'SELECT $$ SET NAMES latin1 $$',
  ],
};

/** Variantes legítimas que no deben rechazarse por mencionar las palabras solo como dato. */
const PERMITIDAS_LECTURA: [string, string][] = [
  ['client_encoding en un literal', "SELECT 'SET client_encoding = latin1' AS x"],
  ['SET NAMES en un literal', "SELECT 'SET NAMES latin1' AS x"],
  ['SET NAMES en comentario de bloque', 'SELECT 1 AS x /* SET NAMES latin1 */'],
  ['SET client_encoding en comentario de línea', 'SELECT 1 AS x -- SET client_encoding = latin1'],
  ['alias entre comillas con las palabras', 'SELECT 1 AS "names", 2 AS "client_encoding"'],
  ['nombres que solo empiezan con la palabra', 'SELECT 1 AS names_x, 2 AS client_encoding_x, 3 AS namesake'],
  ['CTE llamada «names»', 'WITH names AS (SELECT 1 AS a) SELECT a FROM names'],
  ['leer client_encoding', "SELECT current_setting('client_encoding') AS x"],
  ['SHOW client_encoding', 'SHOW client_encoding'],
  ['SET LOCAL de un parámetro ajeno', "SET LOCAL statement_timeout = '5s'"],
];

describe.skipIf(!conBase)('T19a · la guarda veda client_encoding y NAMES (rojo hasta T19b)', () => {
  usarBase('una vez');

  for (const [grupo, sentencias] of Object.entries(VEDADAS_LECTURA)) {
    describe(grupo, () => {
      it.each(sentencias)('%j → ContextoAlterado de mensaje fijo, sin llegar a Postgres', async (texto) => {
        let despues = false;
        const e = await fallo(
          enTienda(ctxTienda(), async (tx) => {
            await tx.execute(sql.raw(texto));
            despues = true;
            return filas(tx, sql`SELECT texto FROM public.notas_prueba`);
          }),
        );
        expect(esSesionAlterada(e), String(e)).toBe(true);
        expect(despues, 'la función siguió tras la sentencia vedada').toBe(false);
        expect(String(e)).not.toMatch(/encoding|names|latin/i);
        expect(String(e)).not.toContain(T2.id);
      });
    });
  }

  it('la guarda vale también en enPlataforma y enPublico', async () => {
    for (const correr of [
      (fn: (tx: Tx) => Promise<unknown>) => enPlataforma(ctxPlataforma(), fn),
      (fn: (tx: Tx) => Promise<unknown>) => enPublico(fn),
    ]) {
      const e = await fallo(correr((tx) => tx.execute(sql`SET LOCAL client_encoding = 'LATIN1'`)));
      expect(esSesionAlterada(e), String(e)).toBe(true);
      const f = await fallo(correr((tx) => tx.execute(sql`SET NAMES latin1`)));
      expect(esSesionAlterada(f), String(f)).toBe(true);
    }
  });

  describe('lo legítimo sigue pasando', () => {
    it.each(PERMITIDAS_LECTURA)('pasa: %s', async (_nombre, texto) => {
      const visto = await enTienda(ctxTienda(), async (tx) => {
        await tx.execute(sql.raw(texto));
        return estado(tx);
      });
      expect([visto.usuario, visto.tienda, visto.ambito]).toEqual(['app_tienda', T2.id, 'tienda']);
    });
  });
});

describe.skipIf(!conBase)('T19a · standard_conforming_strings es on para la aplicación', () => {
  usarBase('una vez');

  it('como regalos_app, sin envoltorio', async () => {
    const valor = await conCliente('app', async (c) => {
      const { rows } = await c.query<{ standard_conforming_strings: string }>('SHOW standard_conforming_strings');
      return rows[0]?.standard_conforming_strings;
    });
    expect(valor).toBe('on');
  });

  it('ni la base ni ningún rol lo cambian por configuración (pg_db_role_setting)', async () => {
    const ajustes = await comoAdmin('leer pg_db_role_setting', async (c) => {
      const { rows } = await c.query<{ rol: string | null; base: string | null; ajuste: string }>(
        `SELECT r.rolname AS rol, d.datname AS base, a AS ajuste
           FROM pg_db_role_setting s
           LEFT JOIN pg_roles r ON r.oid = s.setrole
           LEFT JOIN pg_database d ON d.oid = s.setdatabase
           CROSS JOIN LATERAL unnest(s.setconfig) AS a
          WHERE a ILIKE 'standard_conforming_strings=%'`,
      );
      return rows;
    });
    // Si hubiera un ajuste, solo se admite `on` (que no cambia nada).
    expect(ajustes.filter((a) => a.ajuste.toLowerCase() !== 'standard_conforming_strings=on')).toEqual([]);
  });

  it.each([
    ['enTienda', (fn: (tx: Tx) => Promise<unknown>) => enTienda(ctxTienda(), fn)],
    ['enPlataforma', (fn: (tx: Tx) => Promise<unknown>) => enPlataforma(ctxPlataforma(), fn)],
    ['enPublico', (fn: (tx: Tx) => Promise<unknown>) => enPublico(fn)],
  ] as const)('dentro de %s: on, la barra invertida es un carácter más y la codificación es UTF8', async (_nombre, correr) => {
    const [f] = (await correr((tx) =>
      filas<{ scs: string; largo: number; codificacion: string }>(
        tx,
        sql.raw(String.raw`SELECT current_setting('standard_conforming_strings') AS scs, length('a\nb') AS largo, current_setting('client_encoding') AS codificacion`),
      ),
    )) as { scs: string; largo: number; codificacion: string }[];
    expect(f).toEqual({ scs: 'on', largo: 4, codificacion: 'UTF8' });
  });
});
