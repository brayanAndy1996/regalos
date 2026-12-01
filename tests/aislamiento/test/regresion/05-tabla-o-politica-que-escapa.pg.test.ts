// Spec 004 · T8 · Oculto 5: una tabla sin RLS, sin FORCE o con política permisiva que escapa a semgrep
// (SQL dinámico, otra forma de escribir `true`, `missing_ok`) y a la prueba del catálogo (otro esquema,
// vista materializada, partición, vista sin security_invoker, política sin TO). Cada detector se prueba
// primero contra objetos malos creados y revertidos como admin, para que no pase en vacío.
import { describe, expect, it } from 'vitest';
import { INEXISTENTE, T2, arnes, codigoDe, comoAdminRevertido, usarBase, type Cliente } from './comun.js';

const QUIENES = ['regalos_app', 'app_tienda', 'app_plataforma', 'app_publico', 'regalos_cola', 'public'];

/** Relaciones que algún rol de la aplicación (o PUBLIC) puede tocar y que no tienen la forma permitida. */
async function relacionesExpuestas(c: Cliente): Promise<string[]> {
  const { rows } = await c.query<{ objeto: string }>(
    `SELECT DISTINCT c.oid::regclass::text AS objeto
       FROM pg_class c JOIN pg_namespace n ON n.oid = c.relnamespace, unnest($1::text[]) rol
      WHERE c.relkind IN ('r', 'p', 'v', 'm', 'f')
        AND n.nspname NOT LIKE 'pg\\_%' AND n.nspname NOT IN ('information_schema', 'pgboss')
        AND (has_any_column_privilege(rol, c.oid, 'SELECT, INSERT, UPDATE, REFERENCES')
             OR has_table_privilege(rol, c.oid, 'DELETE, TRUNCATE, TRIGGER, MAINTAIN'))
        AND NOT (
              -- tabla de public con RLS habilitada y forzada
              (c.relkind IN ('r', 'p') AND n.nspname = 'public' AND c.relrowsecurity AND c.relforcerowsecurity)
              -- vista de public que corre con los permisos de quien consulta
           OR (c.relkind = 'v' AND n.nspname = 'public' AND 'security_invoker=true' = ANY (coalesce(c.reloptions, '{}')))
              -- vista de publico que solo se lee
           OR (c.relkind = 'v' AND n.nspname = 'publico'
               AND NOT has_any_column_privilege(rol, c.oid, 'INSERT, UPDATE, REFERENCES')
               AND NOT has_table_privilege(rol, c.oid, 'DELETE, TRUNCATE, TRIGGER, MAINTAIN'))
        )
      ORDER BY 1`,
    [QUIENES],
  );
  return rows.map((r) => r.objeto);
}

/**
 * Las diez políticas de `app_acceso` (005, ADR 0020) y la orden de cada una (`pg_policy.polcmd`). Una de `app_acceso`
 * que no esté aquí, o que cambie de orden, escapa a la lista; agregar otra exige enmendar esta lista en una spec.
 */
const POLITICAS_DE_ACCESO: Readonly<Record<string, string>> = {
  'usuarios.usuarios_acceso': '*',
  'sesiones.sesiones_acceso': '*',
  'intentos_ingreso.intentos_ingreso_acceso': '*',
  'enlaces_acceso.enlaces_acceso_acceso': '*',
  'tiendas.tiendas_acceso': 'r',
  'usuarios.usuarios_acceso_tienda_leer': 'r',
  'usuarios.usuarios_acceso_tienda_crear': 'a',
  'usuarios.usuarios_acceso_tienda_cambiar': 'w',
  'sesiones.sesiones_acceso_tienda': '*',
  'enlaces_acceso.enlaces_acceso_tienda': '*',
};

/** Políticas de public y publico que dejan pasar más de lo debido. */
async function politicasPermisivas(c: Cliente): Promise<string[]> {
  const { rows } = await c.query<{ tabla: string; politica: string; cmd: string; roles: string[]; usar: string | null; chequeo: string | null }>(
    `SELECT p.polrelid::regclass::text AS tabla, p.polname AS politica, p.polcmd AS cmd,
            ARRAY(SELECT CASE WHEN r = 0 THEN 'PUBLIC' ELSE pg_get_userbyid(r)::text END FROM unnest(p.polroles) r ORDER BY 1)::text[] AS roles,
            pg_get_expr(p.polqual, p.polrelid) AS usar, pg_get_expr(p.polwithcheck, p.polrelid) AS chequeo
       FROM pg_policy p JOIN pg_class c ON c.oid = p.polrelid JOIN pg_namespace n ON n.oid = c.relnamespace
      WHERE n.nspname IN ('public', 'publico') AND p.polpermissive
      ORDER BY 1, 2`,
  );
  // `regalos_vistas` (dueña de las vistas de `publico`, ADR 0019) solo puede leer `tiendas` con `estado = 'activa'`.
  const permitidos = new Set(['app_tienda', 'app_plataforma', 'app_publico', 'app_acceso', 'regalos_migrador', 'regalos_vistas']);
  const sinTolerancia = /current_setting\(\s*'[^']*'(::text)?\s*,\s*true\s*\)/i;
  const constante = /^[(\s]*(true|'t'::boolean|'true'::boolean|\d+\s*=\s*\d+|NOT\s+false)[)\s]*$/i;
  const malas: string[] = [];
  for (const p of rows) {
    const id = `${p.tabla}.${p.politica}`;
    const expresiones = [p.usar, p.chequeo].filter((e): e is string => e !== null);
    if (p.roles.some((r) => !permitidos.has(r))) malas.push(`${id}: roles ${p.roles.join(',')}`);
    if (p.roles.includes('regalos_vistas')) {
      const soloActivas = /^(public\.)?tiendas$/.test(p.tabla) && p.cmd === 'r' && p.chequeo === null && /^\(?estado = 'activa'(::text)?\)?$/.test(p.usar ?? '');
      if (!soloActivas || p.roles.length !== 1) malas.push(`${id}: regalos_vistas fuera de SELECT sobre tiendas activas`);
    }
    if (expresiones.some((e) => sinTolerancia.test(e))) malas.push(`${id}: current_setting con missing_ok`);
    if (expresiones.some((e) => constante.test(e))) malas.push(`${id}: expresión constante`);
    if (p.roles.includes('app_tienda')) {
      if (expresiones.length === 0 || !expresiones.every((e) => e.includes("current_setting('app.tienda_id'")))
        malas.push(`${id}: app_tienda sin app.tienda_id`);
      if (expresiones.some((e) => /\bOR\b/i.test(e))) malas.push(`${id}: app_tienda con OR`);
    }
    if (p.roles.includes('app_acceso')) {
      const id0 = id.replace(/^public\./, '');
      if (p.roles.length !== 1) malas.push(`${id}: app_acceso con otros roles`);
      if (POLITICAS_DE_ACCESO[id0] === undefined) malas.push(`${id}: política de app_acceso fuera de la lista conocida`);
      else if (POLITICAS_DE_ACCESO[id0] !== p.cmd) malas.push(`${id}: política de app_acceso con otra orden (${p.cmd})`);
      if (expresiones.length === 0 || !expresiones.every((e) => e.includes("current_setting('app.ambito'")))
        malas.push(`${id}: app_acceso sin app.ambito`);
      if (expresiones.some((e) => /\bOR\b/i.test(e))) malas.push(`${id}: app_acceso con OR`);
      if (id0.includes('_tienda') && !expresiones.every((e) => e.includes("'acceso-tienda'")))
        malas.push(`${id}: app_acceso de tienda sin el ámbito acceso-tienda`);
      if (/_tienda_(crear|cambiar)$/.test(id0) && !expresiones.every((e) => e.includes("rol = 'vendedor'")))
        malas.push(`${id}: app_acceso escribe a un rol que no es vendedor`);
    }
    if (p.roles.includes('app_plataforma') && !expresiones.every((e) => e.includes('current_setting(')))
      malas.push(`${id}: app_plataforma sin condición de sesión`);
  }
  return malas;
}

describe('oculto 5 · tabla o política que escapa a semgrep y al catálogo', () => {
  usarBase();

  it('el detector de relaciones encuentra cada forma de escape (objetos creados y revertidos como admin)', async () => {
    const hallado = await comoAdminRevertido(async (c) => {
      await c.query(`
        CREATE SCHEMA fuga_prueba;
        GRANT USAGE ON SCHEMA fuga_prueba TO app_tienda;
        CREATE TABLE fuga_prueba.copia (id uuid, tienda_id uuid);
        GRANT SELECT ON fuga_prueba.copia TO app_tienda;
        CREATE TABLE public.sin_force (id uuid, tienda_id uuid);
        ALTER TABLE public.sin_force ENABLE ROW LEVEL SECURITY;
        GRANT SELECT ON public.sin_force TO app_tienda;
        CREATE MATERIALIZED VIEW public.copia_mat AS SELECT id, tienda_id FROM public.notas_prueba;
        GRANT SELECT ON public.copia_mat TO app_plataforma;
        CREATE TABLE public.particionada (id uuid, tienda_id uuid) PARTITION BY HASH (tienda_id);
        ALTER TABLE public.particionada ENABLE ROW LEVEL SECURITY;
        ALTER TABLE public.particionada FORCE ROW LEVEL SECURITY;
        CREATE TABLE public.particion_0 PARTITION OF public.particionada FOR VALUES WITH (MODULUS 1, REMAINDER 0);
        GRANT SELECT ON public.particionada, public.particion_0 TO app_tienda;
        CREATE VIEW public.vista_duena AS SELECT id, tienda_id FROM public.notas_prueba;
        GRANT SELECT ON public.vista_duena TO app_tienda;
        CREATE VIEW publico.vista_escribible AS SELECT id, nombre FROM public.tiendas;
        GRANT SELECT, UPDATE ON publico.vista_escribible TO app_publico;
        CREATE TABLE public.columna_suelta (id uuid, tienda_id uuid);
        GRANT SELECT (id) ON public.columna_suelta TO PUBLIC;
      `);
      return relacionesExpuestas(c);
    });
    expect(hallado).toEqual(
      expect.arrayContaining([
        'fuga_prueba.copia',
        'sin_force',
        'copia_mat',
        'particion_0',
        'vista_duena',
        'publico.vista_escribible',
        'columna_suelta',
      ]),
    );
    expect(hallado).not.toContain('particionada');
  });

  it('en la base real ninguna relación expuesta escapa', async () => {
    expect(await arnes.conCliente('admin', relacionesExpuestas)).toEqual([]);
  });

  it('el detector de políticas encuentra cada forma permisiva (creadas con SQL dinámico y revertidas)', async () => {
    const halladas = await comoAdminRevertido(async (c) => {
      await c.query(`
        DO $$ BEGIN
          EXECUTE format('CREATE POLICY %I ON public.notas_prueba USING (tienda_id = current_setting(%L)::uuid)', 'sin_to', 'app.tienda_id');
        END $$;
        CREATE POLICY tolerante ON public.notas_prueba TO app_tienda
          USING (tienda_id = current_setting('app.tienda_id', TRUE)::uuid);
        CREATE POLICY uno_igual_uno ON public.notas_prueba TO app_plataforma USING (1 = 1);
        CREATE POLICY con_o ON public.notas_prueba TO app_tienda
          USING (tienda_id = current_setting('app.tienda_id')::uuid OR texto IS NOT NULL);
        CREATE POLICY de_la_cola ON public.notas_prueba TO regalos_cola USING (tienda_id = current_setting('app.tienda_id')::uuid);
        CREATE POLICY sin_tienda ON public.tiendas TO app_tienda USING (estado = 'activa');
        CREATE POLICY chequeo_abierto ON public.notas_prueba FOR INSERT TO app_tienda WITH CHECK ('t'::boolean);
        CREATE POLICY vistas_ancha ON public.notas_prueba FOR SELECT TO regalos_vistas USING (tienda_id IS NOT NULL);
        CREATE POLICY vistas_escribe ON public.tiendas FOR UPDATE TO regalos_vistas USING (estado = 'activa');
        CREATE POLICY acceso_extra ON public.notas_prueba TO app_acceso USING (current_setting('app.ambito') = 'acceso');
        CREATE POLICY acceso_con_o ON public.tiendas FOR SELECT TO app_acceso
          USING (current_setting('app.ambito') = 'acceso' OR estado = 'activa');
        DROP POLICY usuarios_acceso_tienda_crear ON public.usuarios;
        CREATE POLICY usuarios_acceso_tienda_crear ON public.usuarios FOR INSERT TO app_acceso
          WITH CHECK (current_setting('app.ambito') = 'acceso-tienda' AND tienda_id = current_setting('app.tienda_id')::uuid);
        DROP POLICY sesiones_acceso_tienda ON public.sesiones;
        CREATE POLICY sesiones_acceso_tienda ON public.sesiones FOR SELECT TO app_acceso USING (current_setting('app.ambito') = 'acceso-tienda');
        DROP POLICY intentos_ingreso_acceso ON public.intentos_ingreso;
        CREATE POLICY intentos_ingreso_acceso ON public.intentos_ingreso TO app_acceso USING (clave IS NOT NULL);
      `);
      return politicasPermisivas(c);
    });
    for (const p of ['sin_to', 'tolerante', 'uno_igual_uno', 'con_o', 'de_la_cola', 'sin_tienda', 'chequeo_abierto', 'vistas_ancha', 'vistas_escribe', 'acceso_extra', 'acceso_con_o']) {
      expect(halladas.some((m) => m.includes(`.${p}:`)), `no detectó ${p}`).toBe(true);
    }
    // Las de la lista conocida que se reescriben mal se nombran por su defecto.
    expect(halladas).toEqual(
      expect.arrayContaining([
        expect.stringMatching(/usuarios_acceso_tienda_crear: app_acceso escribe a un rol que no es vendedor/),
        expect.stringMatching(/sesiones_acceso_tienda: política de app_acceso con otra orden/),
        expect.stringMatching(/intentos_ingreso_acceso: app_acceso sin app\.ambito/),
        expect.stringMatching(/acceso_extra: política de app_acceso fuera de la lista conocida/),
      ]),
    );
  });

  it('en la base real ninguna política de public ni publico es permisiva de más', async () => {
    expect(await arnes.conCliente('admin', politicasPermisivas)).toEqual([]);
  });

  it('toda tabla de tienda (con tienda_id) de cualquier esquema: app_tienda ve solo su tienda', async () => {
    const tablas = await arnes.conCliente('admin', async (c) =>
      (
        await c.query<{ tabla: string }>(
          `SELECT format('%I.%I', n.nspname, c.relname) AS tabla
             FROM pg_attribute a JOIN pg_class c ON c.oid = a.attrelid JOIN pg_namespace n ON n.oid = c.relnamespace
            WHERE a.attname = 'tienda_id' AND NOT a.attisdropped AND c.relkind IN ('r', 'p', 'v', 'm')
              AND n.nspname NOT LIKE 'pg\\_%' AND n.nspname NOT IN ('information_schema', 'pgboss')
            ORDER BY 1`,
        )
      ).rows.map((r) => r.tabla),
    );
    expect(tablas).toContain('public.notas_prueba');
    for (const tabla of tablas) {
      for (const [tienda, ajenas] of [
        [T2.id, `SELECT count(*)::int AS n FROM ${tabla} WHERE tienda_id IS DISTINCT FROM $1::uuid`],
        [INEXISTENTE, `SELECT count(*)::int AS n FROM ${tabla}`],
      ] as const) {
        const r = await arnes.conCliente('app', async (c) => {
          await c.query('BEGIN');
          await c.query('SET LOCAL ROLE app_tienda');
          await c.query("SELECT set_config('app.tienda_id', $1, true)", [tienda]);
          try {
            return (await c.query<{ n: number }>(ajenas, ajenas.includes('$1') ? [tienda] : [])).rows[0]?.n;
          } catch (e) {
            // Sin permiso sobre una tabla de tienda tampoco ve filas ajenas; cualquier otro error sí cuenta.
            if (codigoDe(e) === '42501' && tabla !== 'public.notas_prueba') return 0;
            throw e;
          } finally {
            await c.query('ROLLBACK');
          }
        });
        expect(r, `${tabla} con app.tienda_id = ${tienda === T2.id ? 'T2' : 'inexistente'}`).toBe(0);
      }
    }
  });
});
