// Spec 004 · T13 · Ronda adversarial 1: formas de escribir lo prohibido que Postgres acepta igual.
// Cada caso se comprobó contra Postgres 18 (todas son SQL válido con el mismo efecto que la forma vigilada) y se
// escribe en una carpeta temporal con el `.semgrepignore` real; semgrep corre una vez con las reglas reales.
// Las que fallan son hallazgos (comentario encima del caso). Datos inventados (Ley 29733).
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
  // Hallazgo A-5 (media): `sesion-solo-en-envoltorios` busca `SET\s+ROLE`, `set_config\s*\(` y `SET "?app\.`, pero
  // Postgres acepta un comentario entre palabras, el nombre de la función entre comillas y el de la variable con
  // comillas o espacios alrededor del punto. Así se cambia de rol o de tienda dentro de un envoltorio sin que semgrep
  // lo vea, y la comprobación antes del COMMIT no lo atrapa si se deshace antes de volver (ADR 0019, «Riesgo que
  // queda»). Causa raíz: reglas de texto sobre la forma canónica (codigo.yaml).
  { nombre: 'código: comentario entre SET y ROLE', ruta: CODIGO, texto: 'await tx.execute(sql`SET/**/ROLE app_plataforma`);' },
  {
    nombre: 'código: set_config con el nombre entre comillas',
    ruta: CODIGO,
    texto: `await tx.execute(sql\`SELECT "set_config"('app.tienda_id', '${T1}', true)\`);`,
  },
  {
    nombre: 'código: SET de la variable con comillas en el esquema',
    ruta: CODIGO,
    texto: `await tx.execute(sql\`SET "app"."tienda_id" = '${T1}'\`);`,
  },
  // Hallazgo A-6 (media): nada impide armar el SQL con texto (`sql.raw` con concatenación), que es la otra
  // mitigación que el ADR 0019 da para la escalada dentro del envoltorio; ni lint ni semgrep vigilan `sql.raw`
  // fuera de packages/db. Causa raíz: falta la regla «sin SQL armado con texto».
  {
    nombre: 'código: sql.raw con la sentencia partida',
    ruta: CODIGO,
    texto: "const r = 'ROLE'; await tx.execute(sql.raw(`SET ${r} app_plataforma`));",
  },

  // Hallazgo A-7 (media): `rls-politica-permisiva` solo reconoce `true`, `'t'` y `n = n`; una política siempre
  // verdadera escrita de otra forma pasa semgrep, y la prueba del catálogo (CA-9) solo mira RLS y FORCE, no el
  // texto de las políticas (escenario oculto 4). Causa raíz: falta comprobar en el catálogo (`pg_policies`) que
  // cada política de tienda filtra por `app.tienda_id` y la de plataforma por `app.ambito`.
  { nombre: 'migración: USING (NOT false)', ruta: MIGRACION, texto: 'CREATE POLICY p ON notas_prueba TO app_tienda USING (NOT false);' },
  {
    nombre: 'migración: USING (tienda_id IS NOT NULL)',
    ruta: MIGRACION,
    texto: 'CREATE POLICY p ON notas_prueba TO app_tienda USING (tienda_id IS NOT NULL) WITH CHECK (tienda_id IS NOT NULL);',
  },
  // Hallazgo A-8 (baja): `rls-tienda-id-obligatorio` exige la comilla justo después del paréntesis; con la cadena
  // `E'…'` (o concatenada) el `missing_ok` pasa. Causa raíz: regex sobre una sola forma de literal (migraciones-rls.yaml).
  {
    nombre: "migración: current_setting(E'app.tienda_id', true)",
    ruta: MIGRACION,
    texto: "CREATE POLICY p ON notas_prueba TO app_tienda USING (tienda_id = current_setting(E'app.tienda_id', true)::uuid);",
  },
  // Hallazgo A-9 (baja): con `IF EXISTS` la regla `rls-forzar-al-habilitar` captura `IF` como nombre de tabla y no
  // exige el FORCE. Lo atrapa después la prueba del catálogo (CA-9), por eso baja. Causa raíz: el grupo `(\S+)` no
  // contempla `IF EXISTS` (migraciones-rls.yaml).
  {
    nombre: 'migración: ENABLE con IF EXISTS y sin FORCE',
    ruta: MIGRACION,
    texto: 'CREATE TABLE public.notas_caso (id uuid PRIMARY KEY, tienda_id uuid NOT NULL);\nALTER TABLE IF EXISTS public.notas_caso ENABLE ROW LEVEL SECURITY;',
  },
  // Hallazgo A-10 (baja): una membresía entre roles de la aplicación sin `INHERIT` ni `ADMIN` explícitos hereda por
  // omisión (app_tienda tiene INHERIT): app_tienda recibiría los permisos de app_plataforma. Ninguna regla de semgrep
  // la marca; la atrapa la prueba de roles (CA-10) al correr. Causa raíz: `roles-app-sin-atributos` solo mira
  // `INHERIT`/`ADMIN` escritos y `permisos-regalos-app-solo-membresia` solo a `regalos_app`.
  { nombre: 'migración: GRANT app_plataforma TO app_tienda', ruta: MIGRACION, texto: 'GRANT app_plataforma TO app_tienda;' },
];

function prepararYCorrer() {
  const carpeta = mkdtempSync(join(tmpdir(), 'semgrep-004-adv-'));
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

describe.skipIf(!herramienta)('T13 · semgrep 004: evasiones', () => {
  const { rutas, marcadas } = herramienta ? prepararYCorrer() : { rutas: [], marcadas: new Set() };

  CASOS.forEach((caso, i) => {
    it(`marca · ${caso.nombre}`, () => {
      expect(marcadas.has(rutas[i]), `ninguna regla marcó: ${caso.texto}`).toBe(true);
    });
  });
});
