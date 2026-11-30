// Spec 004 · T7: reglas nuevas de semgrep (Alcance «Semgrep de migraciones» y «Semgrep de código»; CA-11).
// Cada caso se escribe en línea en una carpeta temporal y se corre semgrep una sola vez con las reglas reales.
// Una violación debe marcarse (por cualquier regla y, si el caso lo dice, en su línea); un correcto, por ninguna.
// La carpeta temporal lleva el `.semgrepignore` real del repositorio: así se revisan las mismas rutas que en CI
// (sin él, semgrep omite `test/` y `tests/` por defecto y los casos de pruebas pasarían por accidente).
// Datos inventados (Ley 29733).
import { spawnSync } from 'node:child_process';
import { copyFileSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, statSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { buscar, configPaquete, raiz } from './ayuda-herramientas.mjs';

const herramienta = buscar('semgrep');
if (!herramienta && process.env.CI) throw new Error('semgrep no está instalado y estamos en CI');

const T1 = '0192f0a0-0000-7000-8000-000000000001';
const MIGRACION = 'packages/db/migraciones/0009_caso.sql';

/**
 * Casos por regla. `ruta` es relativa a la carpeta del caso; `linea` (1 en adelante) es donde debe empezar el hallazgo
 * cuando el archivo mezcla sentencias permitidas y prohibidas.
 * @type {Array<{ grupo: string, nombre: string, viola: boolean, ruta?: string, linea?: number, sql?: string, codigo?: string }>}
 */
const CASOS = [
  // ── OWNER TO hacia roles de la aplicación ─────────────────────────────────────────────────────────────────────
  { grupo: 'owner-to', viola: true, nombre: 'mayúsculas hacia regalos_app', sql: 'ALTER TABLE tiendas OWNER TO regalos_app;' },
  { grupo: 'owner-to', viola: true, nombre: 'minúsculas con ONLY hacia app_tienda', sql: 'alter table only public.tiendas owner to app_tienda;' },
  { grupo: 'owner-to', viola: true, nombre: 'ONLY y nombres entre comillas hacia app_plataforma', sql: 'ALTER TABLE ONLY "public"."tiendas" OWNER TO "app_plataforma";' },
  { grupo: 'owner-to', viola: true, nombre: 'vista con saltos de línea hacia app_publico', sql: 'ALTER VIEW publico.tiendas_activas\n  OWNER TO\n  app_publico;' },
  { grupo: 'owner-to', viola: true, nombre: 'esquema hacia app_publico', sql: 'ALTER SCHEMA publico OWNER TO app_publico;' },
  { grupo: 'owner-to', viola: true, nombre: 'función hacia regalos_app', sql: 'alter function public.f_inventada() owner to "regalos_app";' },
  { grupo: 'owner-to', viola: true, nombre: 'REASSIGN OWNED hacia regalos_app', sql: 'REASSIGN OWNED BY regalos_migrador TO regalos_app;' },
  { grupo: 'owner-to', viola: true, nombre: 'migración de prueba también', ruta: 'packages/db/test/migraciones/0002_caso.sql', sql: 'ALTER TABLE notas_prueba OWNER TO app_tienda;' },
  {
    grupo: 'owner-to',
    viola: false,
    nombre: 'dueño regalos_migrador',
    sql: [
      'CREATE TABLE tiendas (id uuid PRIMARY KEY, nombre text NOT NULL);',
      'ALTER TABLE tiendas OWNER TO regalos_migrador;',
      'alter table only "public"."tiendas" owner to "regalos_migrador";',
      'ALTER VIEW publico.tiendas_activas OWNER TO regalos_migrador;',
    ].join('\n'),
  },

  // ── SUPERUSER, CREATEROLE, INHERIT TRUE y WITH ADMIN en los roles de la aplicación ──────────────────────────────
  { grupo: 'atributos', viola: true, nombre: 'CREATE ROLE con SUPERUSER', sql: 'CREATE ROLE app_tienda NOLOGIN SUPERUSER;' },
  { grupo: 'atributos', viola: true, nombre: 'minúsculas: createrole en regalos_app', sql: 'alter role regalos_app createrole;' },
  { grupo: 'atributos', viola: true, nombre: 'comillas y WITH SUPERUSER', sql: 'ALTER ROLE "app_publico" WITH SUPERUSER;' },
  { grupo: 'atributos', viola: true, nombre: 'saltos de línea y CREATEROLE', sql: 'CREATE ROLE app_plataforma\n  NOLOGIN\n  CREATEROLE;' },
  { grupo: 'atributos', viola: true, nombre: 'membresía con INHERIT TRUE', sql: 'GRANT app_tienda TO regalos_app WITH INHERIT TRUE;' },
  { grupo: 'atributos', viola: true, nombre: 'minúsculas: inherit true', sql: 'grant app_publico to regalos_app with inherit true;' },
  { grupo: 'atributos', viola: true, nombre: 'WITH ADMIN OPTION', sql: 'GRANT app_plataforma TO regalos_app WITH ADMIN OPTION;' },
  { grupo: 'atributos', viola: true, nombre: 'ADMIN TRUE junto a INHERIT FALSE', sql: 'GRANT app_tienda TO regalos_app WITH ADMIN TRUE, INHERIT FALSE;' },
  { grupo: 'atributos', viola: true, nombre: 'comillas: INHERIT FALSE y luego ADMIN TRUE', sql: 'GRANT "app_tienda" TO "regalos_app" WITH INHERIT FALSE, ADMIN TRUE;' },
  { grupo: 'atributos', viola: true, nombre: 'WITH ADMIN entre roles de la aplicación', sql: 'grant app_tienda to app_publico with admin option;' },
  {
    grupo: 'atributos',
    viola: true,
    nombre: 'una membresía buena no tapa la siguiente con ADMIN',
    linea: 2,
    sql: 'GRANT app_tienda TO regalos_app WITH INHERIT FALSE;\nGRANT app_publico TO regalos_app WITH ADMIN OPTION;',
  },
  {
    grupo: 'atributos',
    viola: false,
    nombre: 'roles NOLOGIN con NO… y membresías con INHERIT FALSE',
    sql: [
      'CREATE ROLE app_tienda NOLOGIN NOSUPERUSER NOCREATEROLE NOCREATEDB NOBYPASSRLS;',
      'create role app_publico nologin nosuperuser nocreaterole;',
      'CREATE ROLE "app_plataforma" NOLOGIN NOINHERIT;',
      'GRANT app_tienda TO regalos_app WITH INHERIT FALSE;',
      'grant app_publico to regalos_app with inherit false;',
      'GRANT "app_plataforma" TO "regalos_app" WITH INHERIT FALSE;',
      'GRANT app_tienda, app_publico\n  TO regalos_app\n  WITH INHERIT FALSE;',
    ].join('\n'),
  },

  // ── ALTER POLICY ────────────────────────────────────────────────────────────────────────────────────────────
  { grupo: 'alter-policy', viola: true, nombre: 'mayúsculas', sql: 'ALTER POLICY notas_por_tienda ON notas_prueba RENAME TO otra_inventada;' },
  { grupo: 'alter-policy', viola: true, nombre: 'minúsculas y comillas', sql: 'alter policy "notas_por_tienda" on "public"."notas_prueba" to app_publico;' },
  { grupo: 'alter-policy', viola: true, nombre: 'saltos de línea', sql: 'ALTER\n  POLICY notas_por_tienda\n  ON notas_prueba RENAME TO otra_inventada;' },

  // ── USING (true) y WITH CHECK (true) ────────────────────────────────────────────────────────────────────────
  { grupo: 'politica-permisiva', viola: true, nombre: 'USING (true)', sql: 'CREATE POLICY p ON notas_prueba USING (true);' },
  { grupo: 'politica-permisiva', viola: true, nombre: 'minúsculas, sin espacio y TRUE', sql: 'create policy p on notas_prueba for select using(TRUE);' },
  { grupo: 'politica-permisiva', viola: true, nombre: 'comillas y saltos de línea dentro del paréntesis', sql: 'CREATE POLICY "p" ON "public"."notas_prueba"\n  USING (\n    true\n  );' },
  { grupo: 'politica-permisiva', viola: true, nombre: 'WITH CHECK (true)', sql: 'CREATE POLICY p ON notas_prueba FOR INSERT WITH CHECK (true);' },
  { grupo: 'politica-permisiva', viola: true, nombre: 'minúsculas: with check( True )', sql: 'create policy p on notas_prueba with check( True );' },
  { grupo: 'politica-permisiva', viola: true, nombre: 'saltos de línea: WITH\\nCHECK (true)', sql: 'CREATE POLICY p ON notas_prueba FOR UPDATE\n  WITH\n  CHECK (true);' },
  {
    grupo: 'politica-permisiva',
    viola: true,
    nombre: 'USING bueno no tapa un WITH CHECK (true) en la línea siguiente',
    linea: 2,
    sql: "CREATE POLICY p ON notas_prueba USING (tienda_id = current_setting('app.tienda_id')::uuid)\nWITH CHECK (true);",
  },
  { grupo: 'politica-permisiva', viola: true, nombre: 'migración de prueba también', ruta: 'packages/db/test/migraciones/0002_caso.sql', sql: 'CREATE POLICY p ON notas_prueba USING (true);' },

  // ── current_setting('app.tienda_id', true) ─────────────────────────────────────────────────────────────────
  { grupo: 'current-setting', viola: true, nombre: 'con missing_ok true', sql: "CREATE POLICY p ON notas_prueba USING (tienda_id = current_setting('app.tienda_id', true)::uuid);" },
  { grupo: 'current-setting', viola: true, nombre: 'mayúsculas y espacios', sql: "CREATE POLICY p ON notas_prueba USING (tienda_id = CURRENT_SETTING( 'app.tienda_id' , TRUE )::uuid);" },
  { grupo: 'current-setting', viola: true, nombre: 'sin espacio tras la coma', sql: "create policy p on \"notas_prueba\" using (tienda_id = current_setting('app.tienda_id',true)::uuid);" },
  { grupo: 'current-setting', viola: true, nombre: 'saltos de línea', sql: "CREATE POLICY p ON notas_prueba USING (tienda_id = current_setting(\n  'app.tienda_id',\n  true\n)::uuid);" },

  // ── row_security ────────────────────────────────────────────────────────────────────────────────────────────
  { grupo: 'row-security', viola: true, nombre: 'SET row_security', sql: 'SET row_security = off;' },
  { grupo: 'row-security', viola: true, nombre: 'en un rol, mayúsculas', sql: 'ALTER ROLE app_tienda SET ROW_SECURITY TO off;' },
  { grupo: 'row-security', viola: true, nombre: 'en la base, minúsculas', sql: 'alter database regalos set row_security = off;' },
  { grupo: 'row-security', viola: true, nombre: 'con set_config', sql: "SELECT set_config('row_security', 'off', false);" },

  // ── GRANT … TO PUBLIC ───────────────────────────────────────────────────────────────────────────────────────
  { grupo: 'grant-public', viola: true, nombre: 'mayúsculas', sql: 'GRANT SELECT ON tiendas TO PUBLIC;' },
  { grupo: 'grant-public', viola: true, nombre: 'minúsculas', sql: 'grant usage on schema publico to public;' },
  { grupo: 'grant-public', viola: true, nombre: 'PUBLIC al final de una lista', sql: 'GRANT SELECT ON publico.tiendas_activas TO app_publico, PUBLIC;' },
  { grupo: 'grant-public', viola: true, nombre: 'comillas y saltos de línea', sql: 'GRANT ALL\n  ON TABLE "public"."notas_prueba"\n  TO\n  PUBLIC;' },

  // ── ALTER DEFAULT PRIVILEGES hacia regalos_app ──────────────────────────────────────────────────────────────
  { grupo: 'default-privileges', viola: true, nombre: 'mayúsculas', sql: 'ALTER DEFAULT PRIVILEGES IN SCHEMA public GRANT SELECT ON TABLES TO regalos_app;' },
  { grupo: 'default-privileges', viola: true, nombre: 'minúsculas, FOR ROLE y comillas', sql: 'alter default privileges for role regalos_migrador grant all on tables to "regalos_app";' },
  { grupo: 'default-privileges', viola: true, nombre: 'saltos de línea', sql: 'ALTER DEFAULT PRIVILEGES\n  IN SCHEMA publico\n  GRANT SELECT ON TABLES\n  TO regalos_app;' },

  // ── GRANT … TO regalos_app: solo la membresía con INHERIT FALSE ─────────────────────────────────────────────
  { grupo: 'grant-regalos-app', viola: true, nombre: 'permiso directo sobre una tabla', sql: 'GRANT SELECT ON tiendas TO regalos_app;' },
  { grupo: 'grant-regalos-app', viola: true, nombre: 'minúsculas y comillas', sql: 'grant select, insert on "public"."notas_prueba" to "regalos_app";' },
  { grupo: 'grant-regalos-app', viola: true, nombre: 'membresía sin INHERIT FALSE', sql: 'GRANT app_tienda TO regalos_app;' },
  { grupo: 'grant-regalos-app', viola: true, nombre: 'saltos de línea en un permiso masivo', sql: 'GRANT ALL ON ALL TABLES IN SCHEMA public\n  TO regalos_app;' },
  { grupo: 'grant-regalos-app', viola: true, nombre: 'WITH GRANT OPTION', sql: 'GRANT USAGE ON SCHEMA publico TO regalos_app WITH GRANT OPTION;' },
  {
    grupo: 'grant-regalos-app',
    viola: true,
    nombre: 'una membresía buena no tapa un permiso directo en la línea siguiente',
    linea: 2,
    sql: 'GRANT app_tienda TO regalos_app WITH INHERIT FALSE;\nGRANT SELECT ON tiendas TO regalos_app;',
  },
  {
    grupo: 'grant-regalos-app',
    viola: true,
    nombre: 'una membresía buena no tapa otra sin INHERIT FALSE',
    linea: 2,
    sql: 'grant app_tienda to regalos_app with inherit false;\ngrant app_publico to regalos_app;',
  },

  // ── Migraciones correctas completas: ninguna regla las marca ────────────────────────────────────────────────
  {
    grupo: 'migracion-correcta',
    viola: false,
    nombre: 'tiendas con RLS forzada, política por tienda y permisos a app_*',
    sql: [
      '-- Tabla global de tiendas (ejemplo inventado).',
      'CREATE TABLE tiendas (id uuid PRIMARY KEY, nombre text NOT NULL, estado text NOT NULL, creada_en timestamptz NOT NULL DEFAULT now());',
      'ALTER TABLE tiendas OWNER TO regalos_migrador;',
      'ALTER TABLE ONLY "public"."tiendas" ENABLE ROW LEVEL SECURITY;',
      'ALTER TABLE ONLY "public"."tiendas" FORCE ROW LEVEL SECURITY;',
      'CREATE POLICY tiendas_propia ON tiendas FOR SELECT TO app_tienda',
      "  USING (id = current_setting('app.tienda_id')::uuid);",
      'CREATE POLICY notas_por_tienda ON notas_prueba TO app_tienda',
      "  USING (tienda_id = current_setting('app.tienda_id')::uuid AND archivada = true)",
      "  WITH CHECK (tienda_id = current_setting('app.tienda_id')::uuid);",
      'REVOKE ALL ON tiendas FROM PUBLIC;',
      'REVOKE ALL ON SCHEMA public FROM PUBLIC;',
      'GRANT USAGE ON SCHEMA public TO app_tienda, app_plataforma;',
      'GRANT SELECT ON tiendas TO app_tienda;',
      'grant select, insert, update on tiendas to app_plataforma;',
    ].join('\n'),
  },
  {
    grupo: 'migracion-correcta',
    viola: false,
    nombre: 'vista pública con permisos solo de lectura a app_publico',
    sql: [
      'CREATE VIEW publico.tiendas_activas WITH (security_barrier) AS',
      "  SELECT id, nombre FROM tiendas WHERE estado = 'activa';",
      'ALTER VIEW publico.tiendas_activas OWNER TO regalos_migrador;',
      'GRANT USAGE ON SCHEMA publico TO app_publico;',
      'GRANT SELECT ON publico.tiendas_activas TO app_publico;',
      'ALTER DEFAULT PRIVILEGES IN SCHEMA publico GRANT SELECT ON TABLES TO app_publico;',
    ].join('\n'),
  },

  // ── Código: SET ROLE, RESET ROLE, SET LOCAL y set_config( solo en envoltorios.ts ───────────────────────────────
  { grupo: 'codigo-sesion', viola: true, nombre: 'SET ROLE en conexion.ts', ruta: 'packages/db/src/conexion.ts', codigo: "await cliente.query('SET ROLE app_plataforma');" },
  { grupo: 'codigo-sesion', viola: true, nombre: 'minúsculas en aplicación', ruta: 'packages/aplicacion/src/pedidos/crear.ts', codigo: 'await tx.execute(sql`set role app_plataforma`);' },
  { grupo: 'codigo-sesion', viola: true, nombre: 'SET SESSION ROLE', ruta: 'packages/aplicacion/src/pedidos/crear.ts', codigo: 'await tx.execute(sql`SET SESSION ROLE app_plataforma`);' },
  { grupo: 'codigo-sesion', viola: true, nombre: 'saltos de línea: SET\\nROLE', ruta: 'apps/api/src/pedidos/pedidos.service.ts', codigo: 'await tx.execute(sql`SET\n    ROLE app_plataforma`);' },
  { grupo: 'codigo-sesion', viola: true, nombre: 'RESET ROLE en la api', ruta: 'apps/api/src/pedidos/pedidos.service.ts', codigo: "await tx.execute(sql.raw('RESET ROLE'));" },
  { grupo: 'codigo-sesion', viola: true, nombre: 'reset role en minúsculas', ruta: 'apps/worker/src/main.ts', codigo: "await cliente.query('reset role');" },
  { grupo: 'codigo-sesion', viola: true, nombre: 'SET LOCAL en el worker', ruta: 'apps/worker/src/main.ts', codigo: `await tx.execute(sql\`SET LOCAL app.tienda_id = '${T1}'\`);` },
  { grupo: 'codigo-sesion', viola: true, nombre: 'set local role dentro de packages/db fuera de envoltorios', ruta: 'packages/db/src/tablas.ts', codigo: "await cliente.query('set local role app_tienda');" },
  { grupo: 'codigo-sesion', viola: true, nombre: 'set_config( en aplicación', ruta: 'packages/aplicacion/src/tiendas/x.ts', codigo: "await tx.execute(sql`select set_config('app.tienda_id', ${id}, true)`);" },
  { grupo: 'codigo-sesion', viola: true, nombre: 'SET_CONFIG ( en mayúsculas con espacio', ruta: 'packages/aplicacion/src/tiendas/x.ts', codigo: "await cliente.query(\"SELECT SET_CONFIG ('app.tienda_id', $1, false)\", [id]);" },
  { grupo: 'codigo-sesion', viola: true, nombre: 'envoltorios.ts homónimo fuera de packages/db/src', ruta: 'apps/api/src/envoltorios.ts', codigo: "await cliente.query('SET ROLE app_plataforma');" },
  {
    grupo: 'codigo-sesion',
    viola: false,
    nombre: 'envoltorios.ts de packages/db',
    ruta: 'packages/db/src/envoltorios.ts',
    codigo: [
      "await cliente.query('SET LOCAL ROLE app_tienda');",
      "await cliente.query(\"SELECT set_config('app.tienda_id', $1, true)\", [ctx.tiendaId]);",
      "await cliente.query('RESET ROLE');",
    ].join('\n'),
  },
  { grupo: 'codigo-sesion', viola: false, nombre: 'prueba de packages/db', ruta: 'packages/db/test/envoltorios.pg.test.ts', codigo: "await tx.execute(sql`SET ROLE app_plataforma`);" },
  { grupo: 'codigo-sesion', viola: false, nombre: 'prueba de tests/aislamiento', ruta: 'tests/aislamiento/roles.test.ts', codigo: "await cliente.query('set local role app_plataforma'); await cliente.query('RESET ROLE');" },
  {
    grupo: 'codigo-sesion',
    viola: false,
    nombre: 'Drizzle .set() e identificadores parecidos',
    ruta: 'packages/aplicacion/src/tiendas/actualizar.ts',
    codigo: [
      "await tx.update(tiendas).set({ estado: 'suspendida' }).where(eq(tiendas.id, id));",
      'const resetRoles = () => [];',
      'const SETTINGS_LOCALES = { idioma: "es-PE" };',
      'configuracion.set_configuracion({ zona: "America/Lima" });',
    ].join('\n'),
  },
];

function archivos(dir) {
  return readdirSync(dir).flatMap((n) => {
    const p = join(dir, n);
    return statSync(p).isDirectory() ? archivos(p) : [p];
  });
}

/** Escribe cada caso en `caso-NN/<ruta>` y corre semgrep sobre todo con las reglas reales. */
function prepararYCorrer() {
  const carpeta = mkdtempSync(join(tmpdir(), 'semgrep-004-'));
  copyFileSync(join(raiz, '.semgrepignore'), join(carpeta, '.semgrepignore'));
  const rutas = CASOS.map((caso, i) => {
    const ruta = `caso-${String(i).padStart(2, '0')}/${caso.ruta ?? MIGRACION}`;
    mkdirSync(dirname(join(carpeta, ruta)), { recursive: true });
    writeFileSync(join(carpeta, ruta), `${caso.sql ?? caso.codigo}\n`);
    return ruta;
  });
  const r = spawnSync(
    'semgrep',
    ['scan', '--config', join(configPaquete, 'semgrep/reglas'), '--metrics=off', '--disable-version-check', '--json', '--quiet', '.'],
    { cwd: carpeta, env: herramienta.entorno, encoding: 'utf8', maxBuffer: 64 * 1024 * 1024 },
  );
  const salida = JSON.parse(r.stdout);
  if (salida.errors?.length) throw new Error(`semgrep falló: ${JSON.stringify(salida.errors)}`);
  const hallazgos = salida.results.map((x) => ({ regla: x.check_id.split('.').pop(), ruta: x.path, linea: x.start.line }));
  return { rutas, hallazgos };
}

describe.skipIf(!herramienta)('semgrep 004: reglas nuevas de migraciones y de código', () => {
  const { rutas, hallazgos } = herramienta ? prepararYCorrer() : { rutas: [], hallazgos: [] };

  CASOS.forEach((caso, i) => {
    const titulo = `${caso.grupo}: ${caso.viola ? 'marca' : 'no marca'} · ${caso.nombre}`;
    it(titulo, () => {
      const propios = hallazgos.filter((h) => h.ruta === rutas[i]);
      if (caso.viola) {
        expect(propios.length, `ninguna regla marcó ${rutas[i]}`).toBeGreaterThan(0);
        if (caso.linea) expect(propios.map((h) => h.linea), `no marcó la línea ${caso.linea}`).toContain(caso.linea);
      } else {
        expect(propios, `falso positivo sobre ${rutas[i]}`).toEqual([]);
      }
    });
  });
});

describe('semgrep 004: toda regla declarada tiene sus ejemplos', () => {
  const reglas = readdirSync(join(configPaquete, 'semgrep/reglas')).filter((n) => /\.ya?ml$/.test(n));
  const ids = reglas.flatMap((n) =>
    [...readFileSync(join(configPaquete, 'semgrep/reglas', n), 'utf8').matchAll(/^\s*-\s*id:\s*(\S+)\s*$/gm)].map((m) => m[1]),
  );
  const ejemplos = join(configPaquete, 'semgrep/ejemplos');

  it('las reglas se leen de los YAML', () => {
    expect(ids.length).toBeGreaterThan(0);
  });

  it.each(ids)('%s: tiene violacion/ y correcto/ con al menos un archivo', (id) => {
    for (const sub of ['violacion', 'correcto']) {
      let lista = [];
      try {
        lista = archivos(join(ejemplos, id, sub));
      } catch {
        lista = [];
      }
      expect(lista.length, `falta semgrep/ejemplos/${id}/${sub}/`).toBeGreaterThan(0);
    }
  });
});
