// Spec 004 · T15 · Ronda adversarial 2: formas de escribir lo prohibido que Postgres (y Drizzle) aceptan igual y
// que las reglas corregidas en T14 no ven. Cada caso se comprobó contra Postgres 18 (ronda2.adv2.pg.test.ts y psql
// como regalos_app y regalos_migrador): mismo efecto que la forma vigilada. Se escriben en una carpeta temporal con
// el `.semgrepignore` real y semgrep corre una vez con las reglas reales. Datos inventados (Ley 29733).
import { spawnSync } from 'node:child_process';
import { copyFileSync, mkdirSync, mkdtempSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { buscar, configPaquete, raiz } from './ayuda-herramientas.mjs';

const herramienta = buscar('semgrep');
if (!herramienta && process.env.CI) throw new Error('semgrep no está instalado y estamos en CI');

const T1 = '0192f0a0-0000-7000-8000-000000000001';
const MIGRACION = 'packages/db/migraciones/0009_caso.sql';
const CODIGO = 'packages/aplicacion/src/pedidos/crear.ts';

/** @type {Array<{ nombre: string, ruta: string, texto: string }>} Todas deben marcarse. */
const CASOS = [
  // Postgres anida los comentarios de bloque (`/* a /* b */ c */`): la regla lo marca igual (regresión, pasa).
  {
    nombre: 'código: comentario anidado entre SET y ROLE',
    ruta: CODIGO,
    texto: 'await tx.execute(sql`SET /* a /* b */ c */ ROLE app_plataforma`);',
  },
  // Hallazgo B-4 (media): identificador Unicode de Postgres (`U&"…"` con `\005f` = `_`): llama a `set_config` sin
  // escribir `set_config`. Causa raíz: la regla busca el nombre literal de la función.
  {
    nombre: 'código: U&"set\\005fconfig"( … )',
    ruta: CODIGO,
    texto: `await tx.execute(sql\`SELECT U&"set\\\\005fconfig"('app.tienda_id', '${T1}', true)\`);`,
  },
  // Hallazgo B-4 (media): `sql.raw` con un literal fijo pasa `sql-sin-texto-armado`, y partido dentro de la
  // plantilla `sql` arma `SET ROLE …` sin que el texto `SET ROLE` aparezca en el código. Lo mismo con
  // `sql.identifier('set_config')`. Causa raíz: las dos reglas miran piezas sueltas, no el SQL que se compone.
  {
    nombre: "código: SET ${sql.raw('ROLE')} dentro de la plantilla",
    ruta: CODIGO,
    texto: "await tx.execute(sql`SET ${sql.raw('ROLE')} app_plataforma`);",
  },
  {
    nombre: "código: sql.identifier('set_config')",
    ruta: CODIGO,
    texto: `await tx.execute(sql\`SELECT \${sql.identifier('set_config')}('app.tienda_id', \${'${T1}'}, true)\`);`,
  },
  // Hallazgo B-4 (media): escape `\u` de JavaScript dentro de la plantilla: Drizzle usa la cadena ya interpretada
  // (`SET ROLE …`), semgrep ve el texto fuente (`SET ROLE`). Causa raíz: regla de texto sobre la fuente.
  {
    nombre: 'código: escape \\u0052 de JavaScript en ROLE',
    ruta: CODIGO,
    texto: 'await tx.execute(sql`SET \\u0052OLE app_plataforma`);',
  },
  // Hallazgo B-5 (media): `rls-nunca-desactivar` busca `SECURITY\s+DEFINER`; con un comentario entre las dos
  // palabras (`/**/` o `-- …` y salto de línea) Postgres crea igual la función SECURITY DEFINER (comprobado:
  // `prosecdef = t`) y ninguna prueba de catálogo mira `pg_proc.prosecdef`. Una función así, del migrador, puede
  // hacer DDL (p. ej. `NO FORCE ROW LEVEL SECURITY`) llamada por la aplicación. Causa raíz: las reglas de
  // migraciones no contemplan comentarios como separador (sí lo hacen las de código desde T14) y CA-9/CA-10 no
  // revisan funciones SECURITY DEFINER en el catálogo.
  {
    nombre: 'migración: SECURITY/**/DEFINER',
    ruta: MIGRACION,
    texto: "CREATE FUNCTION public.caso() RETURNS int LANGUAGE sql SECURITY/**/DEFINER AS 'select 1';",
  },
  {
    nombre: 'migración: SECURITY -- comentario y DEFINER en la línea siguiente',
    ruta: MIGRACION,
    texto: "CREATE FUNCTION public.caso() RETURNS int LANGUAGE sql SECURITY -- x\nDEFINER AS 'select 1';",
  },
];

function prepararYCorrer() {
  const carpeta = mkdtempSync(join(tmpdir(), 'semgrep-004-adv2-'));
  copyFileSync(join(raiz, '.semgrepignore'), join(carpeta, '.semgrepignore'));
  const rutas = CASOS.map((caso, i) => {
    const ruta = `caso-${String(i).padStart(2, '0')}/${caso.ruta}`;
    mkdirSync(dirname(join(carpeta, ruta)), { recursive: true });
    writeFileSync(join(carpeta, ruta), `${caso.texto}\n`);
    return ruta;
  });
  const r = spawnSync(
    'semgrep',
    ['scan', '--config', join(configPaquete, 'semgrep/reglas'), '--metrics=off', '--disable-version-check', '--json', '--quiet', '.'],
    { cwd: carpeta, env: herramienta.entorno, encoding: 'utf8', maxBuffer: 64 * 1024 * 1024 },
  );
  const salida = JSON.parse(r.stdout);
  if (salida.errors?.length) throw new Error(`semgrep falló: ${JSON.stringify(salida.errors)}`);
  return { rutas, marcadas: new Set(salida.results.map((x) => x.path)) };
}

describe.skipIf(!herramienta)('T15 · semgrep 004: evasiones de la ronda 2', () => {
  const { rutas, marcadas } = herramienta ? prepararYCorrer() : { rutas: [], marcadas: new Set() };

  CASOS.forEach((caso, i) => {
    it(`marca · ${caso.nombre}`, () => {
      expect(marcadas.has(rutas[i]), `ninguna regla marcó: ${caso.texto}`).toBe(true);
    });
  });
});
