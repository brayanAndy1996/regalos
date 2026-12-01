// Spec 004 · T6 · CA-10: roles de la aplicación (`regalos_app` y `app_*`, ADR 0019) sin
// atributos peligrosos, sin permisos directos, con membresías no heredables, sin ser dueños de
// nada, y `app_publico` solo con SELECT en `publico`. Se lee el catálogo como admin.
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { conCliente, hayBase, limpiarBase, prepararBase } from './apoyo.js';

const conBase = await hayBase();

const APP = 'regalos_app';
/** Spec 005 (ADR 0020): `app_acceso` es el cuarto rol de la aplicación; el orden es el alfabético del catálogo. */
const ROLES_APP = ['app_acceso', 'app_plataforma', 'app_publico', 'app_tienda'] as const;
const ROLES_DE_LA_APLICACION = [APP, ...ROLES_APP];
/** Esquemas donde viven datos de la aplicación (pg-boss incluido). */
const ESQUEMAS_DE_DATOS = ['public', 'publico', 'pgboss'];

async function consultar<F extends Record<string, unknown>>(sql: string, parametros: unknown[] = []): Promise<F[]> {
  return conCliente('admin', async (c) => (await c.query<F>(sql, parametros)).rows);
}

/** Privilegios concedidos directamente a `rol` en cualquier objeto, como texto «objeto: privilegio». */
async function permisosDirectos(rol: string): Promise<string[]> {
  const filas = await consultar<{ permiso: string }>(
    `WITH r AS (SELECT $1::regrole::oid AS oid)
     SELECT format('tabla %I.%I: %s', n.nspname, c.relname, a.privilege_type) AS permiso
       FROM pg_class c JOIN pg_namespace n ON n.oid = c.relnamespace, aclexplode(c.relacl) a, r WHERE a.grantee = r.oid
     UNION ALL
     SELECT format('columna %I.%I.%I: %s', n.nspname, c.relname, t.attname, a.privilege_type)
       FROM pg_attribute t JOIN pg_class c ON c.oid = t.attrelid JOIN pg_namespace n ON n.oid = c.relnamespace,
            aclexplode(t.attacl) a, r WHERE a.grantee = r.oid
     UNION ALL
     SELECT format('esquema %I: %s', n.nspname, a.privilege_type)
       FROM pg_namespace n, aclexplode(n.nspacl) a, r WHERE a.grantee = r.oid
     UNION ALL
     SELECT format('base %I: %s', d.datname, a.privilege_type)
       FROM pg_database d, aclexplode(d.datacl) a, r WHERE a.grantee = r.oid
     UNION ALL
     SELECT format('función %s: %s', p.oid::regprocedure, a.privilege_type)
       FROM pg_proc p, aclexplode(p.proacl) a, r WHERE a.grantee = r.oid
     UNION ALL
     SELECT format('tipo %s: %s', y.oid::regtype, a.privilege_type)
       FROM pg_type y, aclexplode(y.typacl) a, r WHERE a.grantee = r.oid
     UNION ALL
     SELECT format('por omisión de %s en %s: %s', pg_get_userbyid(d.defaclrole), d.defaclobjtype, a.privilege_type)
       FROM pg_default_acl d, aclexplode(d.defaclacl) a, r WHERE a.grantee = r.oid
     ORDER BY 1`,
    [rol],
  );
  return filas.map((f) => f.permiso);
}

describe.skipIf(!conBase)('CA-10 · roles de la aplicación', () => {
  beforeAll(prepararBase);
  afterAll(limpiarBase);

  it('sin SUPERUSER, BYPASSRLS, CREATEROLE, CREATEDB ni REPLICATION; solo regalos_app entra', async () => {
    const filas = await consultar(
      `SELECT rolname, rolsuper, rolbypassrls, rolcreaterole, rolcreatedb, rolreplication, rolcanlogin
         FROM pg_roles WHERE rolname = ANY($1) ORDER BY rolname`,
      [ROLES_DE_LA_APLICACION],
    );
    const sinAtributos = { rolsuper: false, rolbypassrls: false, rolcreaterole: false, rolcreatedb: false, rolreplication: false };
    expect(filas).toEqual([
      ...ROLES_APP.map((rolname) => ({ rolname, ...sinAtributos, rolcanlogin: false })),
      { rolname: APP, ...sinAtributos, rolcanlogin: true },
    ]);
  });

  it('regalos_app es miembro solo de los cuatro app_* (incluido app_acceso), con INHERIT FALSE, SET TRUE y sin ADMIN', async () => {
    const filas = await consultar(
      `SELECT pg_get_userbyid(m.roleid) AS rol, m.inherit_option, m.set_option, m.admin_option
         FROM pg_auth_members m WHERE m.member = $1::regrole ORDER BY 1`,
      [APP],
    );
    expect(filas).toEqual(
      ROLES_APP.map((rol) => ({ rol, inherit_option: false, set_option: true, admin_option: false })),
    );
  });

  it('nadie más hereda ni puede asumir un app_*', async () => {
    const filas = await consultar(
      `SELECT pg_get_userbyid(m.member) AS miembro, pg_get_userbyid(m.roleid) AS rol, m.inherit_option, m.set_option
         FROM pg_auth_members m
        WHERE m.roleid = ANY($1::regrole[]) AND m.member <> $2::regrole AND (m.inherit_option OR m.set_option)
        ORDER BY 1, 2`,
      [ROLES_APP, APP],
    );
    expect(filas).toEqual([]);
  });

  it('los app_* no son miembros de ningún otro rol', async () => {
    const filas = await consultar(
      `SELECT pg_get_userbyid(m.member) AS miembro, pg_get_userbyid(m.roleid) AS rol
         FROM pg_auth_members m WHERE m.member = ANY($1::regrole[]) ORDER BY 1, 2`,
      [ROLES_APP],
    );
    expect(filas).toEqual([]);
  });

  it('regalos_app no tiene ningún permiso directo (ni por omisión)', async () => {
    expect(await permisosDirectos(APP)).toEqual([]);
  });

  it('regalos_app no tiene permisos efectivos en tablas, vistas ni secuencias, ni crea objetos', async () => {
    const filas = await consultar<{ objeto: string }>(
      `SELECT format('%s', c.oid::regclass) AS objeto
         FROM pg_class c JOIN pg_namespace n ON n.oid = c.relnamespace
        WHERE n.nspname = ANY($2)
          AND ((c.relkind IN ('r', 'p', 'v', 'm', 'f')
                AND has_table_privilege($1::name, c.oid, 'SELECT, INSERT, UPDATE, DELETE, TRUNCATE, REFERENCES, TRIGGER'))
            OR (c.relkind = 'S'
                AND CASE WHEN c.relkind = 'S' THEN has_sequence_privilege($1::name, c.oid, 'USAGE, SELECT, UPDATE') ELSE false END))
       UNION ALL
       SELECT format('CREATE en el esquema %s', n.nspname)
         FROM pg_namespace n WHERE n.nspname = ANY($2) AND has_schema_privilege($1::name, n.oid, 'CREATE')
       UNION ALL
       SELECT 'CREATE o TEMPORARY en la base' WHERE has_database_privilege($1::name, current_database(), 'CREATE, TEMPORARY')
       ORDER BY 1`,
      [APP, ESQUEMAS_DE_DATOS],
    );
    expect(filas).toEqual([]);
  });

  it('ningún rol de la aplicación es dueño de una tabla, vista, secuencia, esquema, función o base', async () => {
    const filas = await consultar(
      `WITH r AS (SELECT unnest($1::regrole[])::oid AS oid)
       SELECT format('%s', c.oid::regclass) AS objeto, pg_get_userbyid(c.relowner) AS dueno
         FROM pg_class c JOIN r ON r.oid = c.relowner
       UNION ALL
       SELECT format('esquema %I', n.nspname), pg_get_userbyid(n.nspowner) FROM pg_namespace n JOIN r ON r.oid = n.nspowner
       UNION ALL
       SELECT format('función %s', p.oid::regprocedure), pg_get_userbyid(p.proowner) FROM pg_proc p JOIN r ON r.oid = p.proowner
       UNION ALL
       SELECT format('base %I', d.datname), pg_get_userbyid(d.datdba) FROM pg_database d JOIN r ON r.oid = d.datdba
       ORDER BY 1`,
      [ROLES_DE_LA_APLICACION],
    );
    expect(filas).toEqual([]);
  });

  describe('app_publico solo con SELECT en `publico`', () => {
    it('sus permisos directos son USAGE del esquema `publico` y SELECT en relaciones de `publico`', async () => {
      const permisos = await permisosDirectos('app_publico');
      expect(permisos).toContain('esquema publico: USAGE');
      expect(permisos).toContain('tabla publico.tiendas_activas: SELECT');
      const otros = permisos.filter((p) => p !== 'esquema publico: USAGE' && !/^(tabla|columna) publico\.[^:]+: SELECT$/.test(p));
      expect(otros).toEqual([]);
    });

    it('en efecto (contando PUBLIC): no escribe en ningún lado y solo lee en `publico`', async () => {
      const filas = await consultar<{ objeto: string }>(
        `SELECT format('%s: escribe', c.oid::regclass) AS objeto
           FROM pg_class c JOIN pg_namespace n ON n.oid = c.relnamespace
          WHERE n.nspname = ANY($2) AND c.relkind IN ('r', 'p', 'v', 'm', 'f')
            AND has_table_privilege($1::name, c.oid, 'INSERT, UPDATE, DELETE, TRUNCATE, REFERENCES, TRIGGER')
         UNION ALL
         SELECT format('%s: lee', c.oid::regclass)
           FROM pg_class c JOIN pg_namespace n ON n.oid = c.relnamespace
          WHERE n.nspname = ANY($2) AND n.nspname <> 'publico' AND c.relkind IN ('r', 'p', 'v', 'm', 'f')
            AND has_table_privilege($1::name, c.oid, 'SELECT')
         UNION ALL
         SELECT format('%s: secuencia', c.oid::regclass)
           FROM pg_class c JOIN pg_namespace n ON n.oid = c.relnamespace
          WHERE n.nspname = ANY($2) AND c.relkind = 'S'
            AND CASE WHEN c.relkind = 'S' THEN has_sequence_privilege($1::name, c.oid, 'USAGE, SELECT, UPDATE') ELSE false END
         UNION ALL
         SELECT format('esquema %s: CREATE', n.nspname)
           FROM pg_namespace n WHERE n.nspname = ANY($2) AND has_schema_privilege($1::name, n.oid, 'CREATE')
         UNION ALL
         SELECT 'esquema pgboss: USAGE' WHERE has_schema_privilege($1::name, 'pgboss', 'USAGE')
         UNION ALL
         SELECT 'base: CREATE o TEMPORARY' WHERE has_database_privilege($1::name, current_database(), 'CREATE, TEMPORARY')
         ORDER BY 1`,
        ['app_publico', ESQUEMAS_DE_DATOS],
      );
      expect(filas).toEqual([]);
    });
  });
});
