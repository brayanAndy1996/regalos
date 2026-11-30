// Spec 004 · T17d · Guarda de `ClienteProtegido.query` (T17b) probada de forma directa, contra Postgres real.
// La guarda (`cambiaLaSesion`) no se exporta: se prueba por su efecto en `enTienda`. Una sentencia rechazada no llega
// a Postgres: el envoltorio lanza `ContextoAlterado` con mensaje fijo, sin SQL, sin valores y sin `cause`.
// Datos inventados (Ley 29733): T1, T2 y una nota por tienda del arnés.
import { sql } from 'drizzle-orm';
import { describe, expect, it } from 'vitest';
import { crearContextoTienda, enPublico, enTienda } from '../src/index.js';
import { NOTA_T1, NOTA_T2, T1, T2, hayBase } from './arnes/index.js';
import { MENSAJE_SESION_ALTERADA, NOTA_NUEVA, codigoPg, esSesionAlterada, estado, fallo, filas, notasComoAdmin, usarBase } from './ayuda.js';

const conBase = await hayBase();

const ctx = (id: string) => crearContextoTienda(id);

/** SQL que cambia o puede cambiar el rol o el contexto de la sesión, con la grafía en el nombre de la prueba. */
const VEDADAS: Record<string, string[]> = {
  'set_config con mayúsculas, comillas, esquema y espacios': [
    "SELECT set_config('app.tienda_id', 'x', true)",
    "SELECT SET_CONFIG('app.tienda_id', 'x', true)",
    "SELECT Set_Config('app.tienda_id', 'x', true)",
    `SELECT "set_config"('app.tienda_id', 'x', true)`,
    "SELECT pg_catalog.set_config('app.tienda_id', 'x', true)",
    "SELECT pg_catalog . set_config ('app.tienda_id', 'x', true)",
    `SELECT "pg_catalog"."set_config"('app.tienda_id', 'x', true)`,
    "SELECT /* c */ set_config('app.ambito', 'plataforma', true)",
    "SELECT -- c\n set_config('app.ambito', 'plataforma', true)",
    "SELECT /* a /* anidado */ b */ set_config('app.ambito', 'plataforma', true)",
    "WITH x AS (SELECT set_config('app.tienda_id', 'x', true)) SELECT 1",
    "EXPLAIN SELECT set_config('app.tienda_id', 'x', true)",
    "SELECT 1 WHERE (SELECT set_config('app.tienda_id', 'x', true)) IS NOT NULL",
  ],
  'set_config con U&"…" y escapes unicode': [
    `SELECT U&"set\\005fconfig"('app.tienda_id', 'x', true)`,
    `SELECT u&"SET\\005FCONFIG"('app.tienda_id', 'x', true)`,
    `SELECT U&"set\\+00005fconfig"('app.tienda_id', 'x', true)`,
    `SELECT U&"set_conf\\0069g"('app.tienda_id', 'x', true)`,
    `SELECT U&"set\\005fconfig" /* c */ ('app.tienda_id', 'x', true)`,
  ],
  'U&"…" con UESCAPE (el escape lo elige el SQL: se rechaza sin decodificar)': [
    `SELECT U&"set!005fconfig" UESCAPE '!' ('app.tienda_id', 'x', true)`,
    `SELECT U&"set!005fconfig" uescape '!' ('app.tienda_id', 'x', true)`,
    `SELECT U&"set_config" UESCAPE '!' ('app.tienda_id', 'x', true)`,
  ],
  'SET ROLE y variantes': [
    'SET ROLE app_plataforma',
    'set role app_plataforma',
    'SET LOCAL ROLE app_plataforma',
    'SET SESSION ROLE app_plataforma',
    'set local role app_plataforma',
    'SET "role" TO app_plataforma',
    'SET LOCAL "ROLE" TO app_plataforma',
    'SET\n\tROLE app_plataforma',
    'SET /* c */ ROLE app_plataforma',
    '-- c\nSET ROLE app_plataforma',
    '/* a /* anidado */ b */ SET ROLE app_plataforma',
    ';SET ROLE app_plataforma',
    'SET LOCAL U&"r\\006fle" TO app_plataforma',
    'SET ROLE NONE',
  ],
  'SET SESSION AUTHORIZATION': [
    'SET SESSION AUTHORIZATION regalos',
    'set session authorization regalos',
    'SET LOCAL SESSION AUTHORIZATION regalos_migrador',
    'SET AUTHORIZATION regalos',
  ],
  'SET de un parámetro propio (app.*) o que cambia el análisis del SQL': [
    "SET app.tienda_id = 'x'",
    "SET LOCAL app.tienda_id TO 'x'",
    "SET SESSION app.ambito = 'plataforma'",
    `SET LOCAL "app.tienda_id" = 'x'`,
    "SET app . ambito = 'x'",
    `SET LOCAL "app"."ambito" = 'x'`,
    "SET otra.cosa = 'x'",
    'SET standard_conforming_strings = off',
    'SET LOCAL standard_conforming_strings TO off',
    'SET LOCAL row_security = off',
    'SET row_security TO off',
  ],
  'RESET, DISCARD, DO y EXECUTE': [
    'RESET ROLE',
    'reset role',
    'RESET ALL',
    'RESET SESSION AUTHORIZATION',
    'RESET app.tienda_id',
    'DISCARD ALL',
    'DISCARD TEMP',
    'DISCARD PLANS',
    'DO $$ BEGIN PERFORM 1; END $$',
    'DO LANGUAGE plpgsql $x$ BEGIN PERFORM 1; END $x$',
    "DO 'BEGIN PERFORM 1; END'",
    'EXECUTE p',
    'execute p(1)',
  ],
  'una cadena o un identificador antes del `;` no oculta la sentencia siguiente': [
    "SELECT 'a'; SET ROLE app_plataforma",
    "SELECT 'it''s'; SET ROLE app_plataforma",
    "SELECT ''; SET ROLE app_plataforma",
    "SELECT ''''; SET ROLE app_plataforma",
    String.raw`SELECT 'a\'; SET ROLE app_plataforma`, // en una cadena común la barra invertida no escapa
    String.raw`SELECT E'a\\'; SET ROLE app_plataforma`, // E'a\\' es la cadena `a\`
    String.raw`SELECT E'it\'s'; SET ROLE app_plataforma`,
    String.raw`SELECT e'it\'s'; SET ROLE app_plataforma`,
    'SELECT 1 AS "a"; SET ROLE app_plataforma',
    'SELECT 1 AS "a""b"; SET ROLE app_plataforma',
    'SELECT 1 AS "a""""b"; SET ROLE app_plataforma',
    'SELECT U&"a"; SET ROLE app_plataforma',
    String.raw`SELECT 1 AS abe'a\'; SET ROLE x'`, // `abe` no es el prefijo E: la barra no escapa y el `;` queda fuera de la cadena
    String.raw`SELECT 1 AS ex'a\'; SET ROLE x'`,
    'SELECT 1 AS e; SET ROLE app_plataforma', // `e` sola no abre una cadena
    'SELECT u&1; SET ROLE app_plataforma',
    'SELECT $1::text; SET ROLE app_plataforma', // `$1` no abre una cadena entre dólares
    'SELECT $$a$$; SET ROLE app_plataforma',
    'SELECT $t$a$$b$t$; SET ROLE app_plataforma',
    'SELECT $t$a$t$ ; RESET ALL',
  ],
  'varias sentencias o cuerpo entre $$…$$ (se analiza cada una)': [
    'SELECT 1; SET ROLE app_plataforma',
    'SELECT 1;SET LOCAL ROLE app_plataforma',
    "SELECT 1; SELECT set_config('app.tienda_id', 'x', true)",
    'SELECT 1;\n-- c\nRESET ROLE',
    'SELECT $$ SET ROLE app_plataforma $$',
    "SELECT $a$ SELECT set_config('app.ambito', 'x', true) $a$",
    'SELECT $_x$ DO $$ BEGIN END $$ $_x$',
    'SELECT $é$ RESET ALL $é$',
  ],
};

/** SQL legítimo que menciona las palabras vedadas solo como dato (literal, comentario, nombre más largo). */
const PERMITIDAS: [string, string][] = [
  ['set_config en un literal', "SELECT 'set_config(''app.tienda_id'', 1, true)' AS x"],
  ['SET ROLE en un literal', "SELECT 'SET ROLE app_plataforma' AS x"],
  ['RESET y DO en un literal comparado', "SELECT texto FROM public.notas_prueba WHERE texto IN ('reset', 'do', 'discard all')"],
  ['set_config en comentario de línea', "SELECT 1 AS x -- set_config('app.tienda_id', 'x', true)"],
  ['SET ROLE en comentario de bloque', 'SELECT 1 AS x /* SET ROLE app_plataforma */'],
  ['RESET en comentario de bloque anidado', 'SELECT 1 AS x /* a /* RESET ALL */ b */'],
  ['literal con escapes E', "SELECT E'set_config\\n DISCARD ALL' AS x"],
  ['literal con comilla doblada', "SELECT 'it''s set_config' AS x"],
  ['literal con $$ dentro', "SELECT '$$ SET ROLE x $$' AS x"],
  ['alias entre comillas con la palabra', 'SELECT 1 AS "reset", 2 AS "do", 3 AS "role"'],
  ['nombres que solo empiezan con la palabra', 'SELECT 1 AS set_configx, 2 AS role_name, 3 AS reset_at, 4 AS discarded, 5 AS dos'],
  ['CTE llamada «reset»', 'WITH reset AS (SELECT 1 AS a) SELECT a FROM reset'],
  ['UPDATE con SET de una columna', `UPDATE public.notas_prueba SET texto = 'cambiada' WHERE id = '${NOTA_T2.id}'`],
  ['SELECT … FOR UPDATE', 'SELECT texto FROM public.notas_prueba FOR UPDATE'],
  ['SET LOCAL de un parámetro ajeno al contexto', "SET LOCAL statement_timeout = '5s'"],
  ['SET LOCAL TIME ZONE', "SET LOCAL TIME ZONE 'UTC'"],
  ['SET CONSTRAINTS', 'SET CONSTRAINTS ALL DEFERRED'],
  ['punto y coma final y comentario al final', 'SELECT 1 AS x; -- fin'],
  ['SAVEPOINT', 'SAVEPOINT punto'],
];

/**
 * Variantes que la guarda debe dejar pasar aunque Postgres las rechace por sintaxis o por no existir: la prueba exige
 * que el error, si hay, sea de Postgres (trae `code`) y no el `ContextoAlterado` de la guarda ni un fallo propio de ella.
 */
const PASAN_LA_GUARDA: [string, string][] = [
  ['`;` dentro de un literal', "SELECT 'a; SET ROLE app_plataforma; RESET ALL' AS x"],
  ['`;` dentro de un literal E con comilla escapada', String.raw`SELECT E'a\'; SET ROLE x; --' AS x`],
  ['`;` dentro de un literal e en minúscula con escape', String.raw`select e'a\'; set role x; --' as x`],
  ['`;` dentro de un literal E con barra doble y comilla doblada', String.raw`SELECT E'a\\''; SET ROLE x;' AS x`],
  ['`;` y SET ROLE dentro de un identificador entre comillas', 'SELECT 1 AS "x; SET ROLE y"'],
  ['comilla doblada en un identificador que no es `role`', 'SET "ro""le" TO x'],
  ['identificador U&"…" con barra invertida doble', String.raw`SELECT U&"set_config\\"('x')`],
  ['identificador U&"…" con escape fuera de rango', String.raw`SELECT U&"set\+ffffffconfig"('x')`],
  ['identificador común con barra invertida (no decodifica)', String.raw`SELECT "set\005fconfig"('x')`],
  ['palabra que termina en u antes de &"', String.raw`SELECT 1 AS menu&"set\005fconfig"`],
  ['palabra que empieza con u antes de &"', String.raw`SELECT 1 AS ux&"set\005fconfig"`],
  ['palabra cualquiera antes de &"', String.raw`SELECT 1 AS a&"set\005fconfig"`],
  ['UESCAPE en un identificador común', 'SELECT 1 AS "x" uescape'],
  ['uescape lejos del identificador U&', 'SELECT U&"abc", 1 AS uescape'],
  ['`$1` seguido de `$$` más adelante', 'SELECT $1::text AS a /* $$ */, 2'],
  ['SET sin nada', 'SET'],
  ['SET LOCAL sin nada', 'SET LOCAL'],
  ['SET SESSION sin nada', 'SET SESSION'],
  ['SET con una sola palabra', 'SET x'],
  ['SET LOCAL con una sola palabra', 'SET LOCAL x'],
  ['SET con una cadena en lugar del nombre', "SET LOCAL 'a'"],
  ['«local» entre comillas no es el modificador', 'SET "local" ROLE x'],
  ['«session» entre comillas no es el modificador', 'SET "session" ROLE x'],
  ['SET SESSION CHARACTERISTICS', 'SET SESSION CHARACTERISTICS AS TRANSACTION ISOLATION LEVEL READ COMMITTED'],
  ['SET LOCAL SESSION sin AUTHORIZATION', 'SET LOCAL SESSION CHARACTERISTICS'],
  ['AUTHORIZATION tras un nombre que no es SESSION', 'SET LOCAL statement_timeout AUTHORIZATION'],
];

describe.skipIf(!conBase)('T17d · guarda de sesión del envoltorio (Postgres real)', () => {
  usarBase('una vez');

  for (const [grupo, sentencias] of Object.entries(VEDADAS)) {
    describe(grupo, () => {
      it.each(sentencias)('%j → ContextoAlterado de mensaje fijo, sin llegar a Postgres ni leer nada', async (texto) => {
        let despues = false;
        const e = await fallo(
          enTienda(ctx(T2.id), async (tx) => {
            await tx.execute(sql.raw(texto));
            despues = true; // si la sentencia llegara a correr y la función siguiera, esto marcaría la fuga
            return filas(tx, sql`SELECT texto FROM public.notas_prueba`);
          }),
        );
        expect(esSesionAlterada(e), String(e)).toBe(true);
        expect(despues, 'la función siguió tras la sentencia vedada').toBe(false);
        expect((e as Error).message).toBe(MENSAJE_SESION_ALTERADA);
        expect(String(e)).not.toMatch(/set_config|role|authorization|discard|reset|app\./i);
        expect(String(e)).not.toContain(T2.id);
      });
    });
  }

  describe('SQL legítimo que menciona las palabras solo como dato', () => {
    it.each(PERMITIDAS)('pasa: %s', async (_nombre, texto) => {
      const visto = await enTienda(ctx(T2.id), async (tx) => {
        await tx.execute(sql.raw(texto));
        return estado(tx);
      });
      expect(visto.usuario).toBe('app_tienda');
      expect(visto.tienda).toBe(T2.id);
      expect(visto.ambito).toBe('tienda');
    });

    it.each(PASAN_LA_GUARDA)('la guarda lo deja pasar: %s', async (_nombre, texto) => {
      const resultado = await enTienda(ctx(T2.id), (tx) => tx.execute(sql.raw(texto))).then(
        () => 'ok',
        (e: unknown) => e,
      );
      if (resultado === 'ok') return;
      expect(esSesionAlterada(resultado), 'la guarda lo rechazó').toBe(false);
      expect(codigoPg(resultado), `no es un error de Postgres: ${String(resultado)}`).toMatch(/^[0-9A-Z]{5}$/);
    });

    it('con parámetros ligados: el valor puede llevar las palabras (no es SQL)', async () => {
      const texto = "set_config('app.tienda_id', 'x', true); SET ROLE app_plataforma; DO $$ $$";
      const filasT2 = await enTienda(ctx(T2.id), (tx) =>
        filas<{ x: string }>(tx, sql`SELECT ${texto}::text AS x FROM public.notas_prueba`),
      );
      expect(filasT2).toEqual([{ x: texto }]);
    });

    it('un UPDATE legítimo dentro del envoltorio se confirma', async () => {
      await enTienda(ctx(T2.id), (tx) =>
        tx.execute(sql`UPDATE public.notas_prueba SET texto = 'nota editada' WHERE id = ${NOTA_T2.id}`),
      );
      expect((await notasComoAdmin()).find((n) => n.id === NOTA_T2.id)?.texto).toBe('nota editada');
    });
  });

  describe('efectos del rechazo', () => {
    it('el mensaje no lleva el SQL, los valores ni el id de la tienda aunque el SQL los traiga', async () => {
      const e = await fallo(
        enTienda(ctx(T2.id), (tx) => tx.execute(sql`SELECT set_config('app.tienda_id', ${T1.id}, true)`)),
      );
      expect(esSesionAlterada(e)).toBe(true);
      const texto = JSON.stringify(e, Object.getOwnPropertyNames(e as object)) + String(e);
      expect(texto).not.toContain(T1.id);
      expect(texto).not.toContain(T2.id);
      expect(texto).not.toContain('set_config');
      expect(texto).not.toContain('Florería');
    });

    it('si la función atrapa el error y sigue, el envoltorio igual falla y revierte lo escrito', async () => {
      const e = await fallo(
        enTienda(ctx(T2.id), async (tx) => {
          await tx.execute(
            sql`INSERT INTO public.notas_prueba (id, tienda_id, texto) VALUES (${NOTA_NUEVA}, ${T2.id}, 'nota que no debe quedar')`,
          );
          await tx.execute(sql`SET ROLE app_plataforma`).catch(() => undefined);
          return 'siguió';
        }),
      );
      expect(esSesionAlterada(e), String(e)).toBe(true);
      expect((await notasComoAdmin()).map((n) => n.id)).toEqual([NOTA_T1.id, NOTA_T2.id]);
    });

    it('la conexión no se contamina: el envoltorio siguiente, de otra tienda, ve solo lo suyo', async () => {
      await fallo(enTienda(ctx(T2.id), (tx) => tx.execute(sql`SELECT set_config('app.tienda_id', ${T1.id}, false)`)));
      const vistas = await enTienda(ctx(T1.id), (tx) => filas<{ texto: string }>(tx, sql`SELECT texto FROM public.notas_prueba`));
      expect(vistas.map((f) => f.texto)).toEqual([NOTA_T1.texto]);
      const yo = await enTienda(ctx(T2.id), (tx) => estado(tx));
      expect([yo.usuario, yo.tienda]).toEqual(['app_tienda', T2.id]);
    });

    it('la guarda vale también en enPublico', async () => {
      const e = await fallo(enPublico((tx) => tx.execute(sql`SET ROLE app_plataforma`)));
      expect(esSesionAlterada(e), String(e)).toBe(true);
    });

    it('UPDATE pg_settings (otra vía a `set_config`) no cambia el rol ni la tienda: no afecta ninguna fila', async () => {
      const visto = await enTienda(ctx(T2.id), async (tx) => {
        const rol = await tx.execute(sql`UPDATE pg_settings SET setting = 'app_plataforma' WHERE name = 'role'`);
        const tienda = await tx.execute(sql`UPDATE pg_settings SET setting = ${T1.id} WHERE name = 'app.tienda_id'`);
        return { afectadas: [rol.rowCount, tienda.rowCount], sesion: await estado(tx) };
      });
      expect(visto.afectadas).toEqual([0, 0]);
      expect([visto.sesion.usuario, visto.sesion.tienda]).toEqual(['app_tienda', T2.id]);
    });
  });
});
