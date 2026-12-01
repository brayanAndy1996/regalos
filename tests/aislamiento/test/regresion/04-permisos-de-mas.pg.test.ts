// Spec 004 · T8 · Oculto 4: roles con permisos de más, leídos del catálogo real (no del texto de las
// migraciones): membresías heredables o de más, permisos a PUBLIC (también TEMP y CREATE en la base),
// dueños, privilegios por omisión, TRUNCATE/TRIGGER/REFERENCES y app_publico que escribe.
import { describe, expect, it } from 'vitest';
import { ESTADO_SEMBRADO, ROLES_APLICACION, ROLES_APP, T1, arnes, db, estadoReal, fallaCon, filas, sql, usarBase } from './comun.js';

const ESQUEMAS_PROPIOS = ['public', 'publico', 'drizzle', 'pgboss'];
const TODOS = [...ROLES_APLICACION, 'regalos_cola'];

function comoAdmin<T = Record<string, unknown>>(texto: string, valores: unknown[] = []): Promise<T[]> {
  return arnes.conCliente('admin', async (c) => (await c.query(texto, valores)).rows as T[]);
}

describe('oculto 4 · permisos de más en el catálogo', () => {
  usarBase();

  it('membresías: regalos_app solo en los cuatro app_*, sin herencia ni ADMIN; app_* y regalos_cola en ninguno', async () => {
    const r = await comoAdmin(
      `SELECT miembro.rolname AS miembro, rol.rolname AS rol, a.inherit_option AS hereda, a.admin_option AS admin, a.set_option AS set
         FROM pg_auth_members a
         JOIN pg_roles miembro ON miembro.oid = a.member
         JOIN pg_roles rol ON rol.oid = a.roleid
        WHERE miembro.rolname = ANY($1)
        ORDER BY 1, 2`,
      [TODOS],
    );
    expect(r).toEqual(
      ['app_acceso', 'app_plataforma', 'app_publico', 'app_tienda'].map((rol) => ({ miembro: 'regalos_app', rol, hereda: false, admin: false, set: true })),
    );
  });

  it('los app_* no tienen más miembros que regalos_app (salvo el migrador sin SET ni herencia)', async () => {
    const r = await comoAdmin(
      `SELECT miembro.rolname AS miembro, rol.rolname AS rol, a.inherit_option AS hereda, a.set_option AS set
         FROM pg_auth_members a
         JOIN pg_roles miembro ON miembro.oid = a.member
         JOIN pg_roles rol ON rol.oid = a.roleid
        WHERE rol.rolname = ANY($1) AND miembro.rolname <> 'regalos_app' AND NOT miembro.rolsuper
          AND NOT (miembro.rolname = 'regalos_migrador' AND NOT a.inherit_option AND NOT a.set_option)
        ORDER BY 1, 2`,
      [[...ROLES_APP]],
    );
    expect(r).toEqual([]);
  });

  it('atributos: ninguno es superusuario, BYPASSRLS, CREATEROLE, CREATEDB ni de replicación; app_* sin LOGIN', async () => {
    const r = await comoAdmin<{ rolname: string; malo: boolean }>(
      `SELECT rolname,
              rolsuper OR rolbypassrls OR rolcreaterole OR rolcreatedb OR rolreplication
                OR (rolname LIKE 'app\\_%' AND rolcanlogin) AS malo
         FROM pg_roles WHERE rolname = ANY($1) ORDER BY rolname`,
      [TODOS],
    );
    expect(r).toEqual([...TODOS].sort().map((rolname) => ({ rolname, malo: false })));
  });

  it('PUBLIC no tiene permisos en tablas, vistas, columnas ni secuencias de los esquemas propios', async () => {
    const r = await comoAdmin(
      `SELECT c.oid::regclass::text AS objeto, p.privilege_type AS permiso
         FROM pg_class c JOIN pg_namespace n ON n.oid = c.relnamespace, aclexplode(c.relacl) p
        WHERE n.nspname = ANY($1) AND p.grantee = 0
       UNION ALL
       SELECT c.oid::regclass::text || '.' || a.attname, p.privilege_type
         FROM pg_attribute a JOIN pg_class c ON c.oid = a.attrelid JOIN pg_namespace n ON n.oid = c.relnamespace,
              aclexplode(a.attacl) p
        WHERE n.nspname = ANY($1) AND p.grantee = 0`,
      [ESQUEMAS_PROPIOS],
    );
    expect(r).toEqual([]);
  });

  it('sin CREATE en esquemas ni en la base, ni TEMP, para la aplicación, la cola (fuera de pgboss) ni PUBLIC', async () => {
    const r = await comoAdmin(
      `SELECT rol, n.nspname AS esquema
         FROM unnest($1::text[]) rol, pg_namespace n
        WHERE n.nspname NOT LIKE 'pg\\_%' AND n.nspname <> 'information_schema'
          AND NOT (rol = 'regalos_cola' AND n.nspname = 'pgboss')
          AND has_schema_privilege(rol, n.oid, 'CREATE')
       UNION ALL
       SELECT rol, 'base: ' || p
         FROM unnest($1::text[]) rol, unnest(ARRAY['CREATE', 'TEMPORARY']) p
        WHERE has_database_privilege(rol, current_database(), p)`,
      [[...TODOS, 'public']],
    );
    expect(r).toEqual([]);
  });

  it('ningún rol de la aplicación es dueño de nada: base, esquemas, relaciones, funciones ni tipos', async () => {
    const r = await comoAdmin(
      `WITH app AS (SELECT oid FROM pg_roles WHERE rolname = ANY($1))
       SELECT 'base' AS clase, datname::text AS nombre FROM pg_database WHERE datdba IN (SELECT oid FROM app)
       UNION ALL SELECT 'esquema', nspname::text FROM pg_namespace WHERE nspowner IN (SELECT oid FROM app)
       UNION ALL SELECT 'relación', oid::regclass::text FROM pg_class WHERE relowner IN (SELECT oid FROM app)
       UNION ALL SELECT 'función', oid::regprocedure::text FROM pg_proc WHERE proowner IN (SELECT oid FROM app)
       UNION ALL SELECT 'tipo', oid::regtype::text FROM pg_type WHERE typowner IN (SELECT oid FROM app)`,
      [[...ROLES_APLICACION]],
    );
    expect(r).toEqual([]);
  });

  it('ningún privilegio por omisión hacia regalos_app, PUBLIC (tablas y secuencias) ni la cola fuera de pgboss', async () => {
    // Para funciones y tipos el ACL por omisión de Postgres ya trae a PUBLIC: solo se miran tablas ('r') y secuencias ('S').
    const r = await comoAdmin(
      `SELECT pg_get_userbyid(d.defaclrole) AS de, d.defaclobjtype AS tipo,
              CASE WHEN p.grantee = 0 THEN 'PUBLIC' ELSE pg_get_userbyid(p.grantee) END AS para, p.privilege_type AS permiso
         FROM pg_default_acl d, aclexplode(d.defaclacl) p
        WHERE (p.grantee = 0 AND d.defaclobjtype IN ('r', 'S'))
           OR pg_get_userbyid(p.grantee) = 'regalos_app'
           OR (pg_get_userbyid(p.grantee) = 'regalos_cola' AND d.defaclnamespace IS DISTINCT FROM to_regnamespace('pgboss')::oid)`,
    );
    expect(r).toEqual([]);
  });

  it('regalos_app sin ningún permiso directo en relaciones (ni de columna) de cualquier esquema', async () => {
    const r = await comoAdmin(
      `SELECT c.oid::regclass::text AS objeto
         FROM pg_class c JOIN pg_namespace n ON n.oid = c.relnamespace
        WHERE n.nspname NOT LIKE 'pg\\_%' AND n.nspname <> 'information_schema' AND c.relkind IN ('r','p','v','m','f')
          AND (has_any_column_privilege('regalos_app', c.oid, 'SELECT, INSERT, UPDATE, REFERENCES')
               OR has_table_privilege('regalos_app', c.oid, 'DELETE, TRUNCATE, TRIGGER, MAINTAIN'))`,
    );
    expect(r).toEqual([]);
  });

  it('app_publico: solo SELECT y solo en publico (sin columnas sueltas de tablas de public ni de drizzle)', async () => {
    const r = await comoAdmin(
      `SELECT c.oid::regclass::text AS objeto
         FROM pg_class c JOIN pg_namespace n ON n.oid = c.relnamespace
        WHERE n.nspname = ANY($1) AND c.relkind IN ('r','p','v','m','f')
          AND (has_any_column_privilege('app_publico', c.oid, 'INSERT, UPDATE, REFERENCES')
               OR has_table_privilege('app_publico', c.oid, 'DELETE, TRUNCATE, TRIGGER, MAINTAIN')
               OR (n.nspname <> 'publico' AND has_any_column_privilege('app_publico', c.oid, 'SELECT')))`,
      [['public', 'publico', 'drizzle']],
    );
    expect(r).toEqual([]);
  });

  it('app_*: sin TRUNCATE (salta la RLS), TRIGGER, REFERENCES ni MAINTAIN en ninguna relación', async () => {
    const r = await comoAdmin(
      `SELECT rol, c.oid::regclass::text AS objeto
         FROM unnest($1::text[]) rol, pg_class c JOIN pg_namespace n ON n.oid = c.relnamespace
        WHERE n.nspname NOT LIKE 'pg\\_%' AND n.nspname <> 'information_schema' AND c.relkind IN ('r','p','v','m','f')
          AND (has_table_privilege(rol, c.oid, 'TRUNCATE, TRIGGER, MAINTAIN') OR has_any_column_privilege(rol, c.oid, 'REFERENCES'))`,
      [[...ROLES_APP]],
    );
    expect(r).toEqual([]);
  });

  it('app_* en pgboss: sin UPDATE ni DELETE (solo insertan trabajos)', async () => {
    const r = await comoAdmin(
      `SELECT rol, c.oid::regclass::text AS objeto
         FROM unnest($1::text[]) rol, pg_class c JOIN pg_namespace n ON n.oid = c.relnamespace
        WHERE n.nspname = 'pgboss' AND c.relkind IN ('r','p','v','m','f')
          AND (has_table_privilege(rol, c.oid, 'DELETE') OR has_any_column_privilege(rol, c.oid, 'UPDATE'))`,
      [[...ROLES_APP]],
    );
    expect(r).toEqual([]);
  });

  it('regalos_cola: ningún permiso fuera de pgboss', async () => {
    const r = await comoAdmin(
      `SELECT c.oid::regclass::text AS objeto
         FROM pg_class c JOIN pg_namespace n ON n.oid = c.relnamespace
        WHERE n.nspname NOT LIKE 'pg\\_%' AND n.nspname NOT IN ('information_schema', 'pgboss') AND c.relkind IN ('r','p','v','m','f')
          AND (has_any_column_privilege('regalos_cola', c.oid, 'SELECT, INSERT, UPDATE, REFERENCES')
               OR has_table_privilege('regalos_cola', c.oid, 'DELETE, TRUNCATE, TRIGGER, MAINTAIN'))`,
    );
    expect(r).toEqual([]);
  });

  it('enPublico no escribe a través de la vista (que es actualizable) ni a las tablas', async () => {
    for (const consulta of [
      sql`UPDATE publico.tiendas_activas SET nombre = 'cambiada desde público' WHERE id = ${T1.id}::uuid`,
      sql`DELETE FROM publico.tiendas_activas`,
      sql`INSERT INTO publico.tiendas_activas (id, nombre) VALUES ('0192f0a0-0000-7000-8000-000000000098'::uuid, 'Intrusa')`,
      sql`UPDATE public.tiendas SET nombre = 'cambiada desde público'`,
    ]) {
      await fallaCon(
        db.enPublico((tx) => filas(tx, consulta)),
        '42501',
      );
    }
    expect(await estadoReal()).toEqual(ESTADO_SEMBRADO);
  });
});
