// Spec 004 · Corrección de H-27 (A-7) · Catálogo de políticas (`pg_policies`), no solo el texto de las migraciones.
// Semgrep mira el SQL escrito; `USING (NOT false)`, `IS NOT NULL` o `… OR true` se le escapan. Aquí se lee lo que
// Postgres guardó (deparseado y normalizado) y se compara contra una lista cerrada de predicados permitidos:
//   - Tabla de tienda: toda tabla de `public`/`publico` con columna `tienda_id`, y `public.tiendas` (por `id`).
//     Debe tener RLS habilitada y forzada y al menos una política permisiva para `app_tienda`.
//   - Toda política permisiva que alcance a `app_tienda` (TO app_tienda) dice exactamente
//     `<columna> = current_setting('app.tienda_id')::uuid` en USING y en WITH CHECK (si lo tiene): sin
//     `missing_ok`, sin `true`, sin `NOT false`, sin `IS NOT NULL` a secas y sin nada añadido con OR.
//   - Las demás solo pueden ser la de `app_plataforma` (`app.ambito = 'plataforma'`), la de `regalos_vistas`
//     sobre `tiendas` (`estado = 'activa'`) y las de `app_acceso` (005, ADR 0020), cada una con un predicado de la
//     lista cerrada de su tabla (`app.ambito = 'acceso'` o `'acceso-tienda'` con la tienda y, para escribir, el rol
//     `vendedor`). `usuarios` es global (tiene `tienda_id` nulo para la plataforma) pero entra en la revisión de
//     tabla de tienda por su columna y su política de `app_tienda`. Ninguna política va a PUBLIC ni a otro rol.
// Las restrictivas solo recortan (se combinan con AND) y no se revisan. Agregar otra forma de predicado
// exige enmendar esta lista en una spec. La autoprueba crea políticas malas en una transacción revertida.
//
// Esquema `pgboss` (H-24, cola/0003_rls_trabajos.sql): toda tabla en la que app_tienda o app_plataforma pueden
// insertar (hoy solo `pgboss.job_common`) tiene RLS habilitada y forzada, y una política de INSERT para app_tienda.
// Sus políticas permisivas solo pueden ser:
//   - app_tienda, solo INSERT o SELECT: `(data ->> 'tiendaId') = (current_setting('app.tienda_id')::uuid)::text`;
//   - app_plataforma: `app.ambito = 'plataforma'`;
//   - regalos_cola (dueño, pg-boss): `session_user = 'regalos_cola'`.
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { conCliente, hayBase, limpiarBase, prepararBase } from './apoyo.js';

const conBase = await hayBase();

const ESQUEMAS = ['public', 'publico'];

/** Predicados permitidos tal como los deparsea Postgres 18 (`pg_policies.qual` / `with_check`). */
const PREDICADO_TIENDA = (columna: string) => `(${columna} = (current_setting('app.tienda_id'::text))::uuid)`;
const PREDICADO_PLATAFORMA = "(current_setting('app.ambito'::text) = 'plataforma'::text)";
const PREDICADO_VISTAS = "(estado = 'activa'::text)";

/** Predicados de `app_acceso` (ADR 0020, «Políticas»), tal como los deparsea Postgres 18. */
const AMBITO_ACCESO = "(current_setting('app.ambito'::text) = 'acceso'::text)";
const AMBITO_ACCESO_TIENDA = "(current_setting('app.ambito'::text) = 'acceso-tienda'::text)";
const DE_LA_TIENDA = "(tienda_id = (current_setting('app.tienda_id'::text))::uuid)";
const ES_VENDEDOR = "(rol = 'vendedor'::text)";
/** Del vendedor de la tienda: `usuarios` por sí misma y `sesiones` y `enlaces_acceso` por su `usuario_id`. */
const EXISTE_VENDEDOR_DE_LA_TIENDA = (tabla: string) =>
  `(EXISTS ( SELECT 1 FROM usuarios u WHERE ((u.id = ${tabla}.usuario_id) AND (u.tienda_id = (current_setting('app.tienda_id'::text))::uuid) AND (u.rol = 'vendedor'::text))))`;

/**
 * Lista cerrada de predicados de `app_acceso` por tabla; el global vale en las cinco y el de tienda solo donde se indica.
 * En `usuarios`, leer a toda la tienda vale solo para `SELECT`: escribir exige además `rol = 'vendedor'`.
 */
const LEER_DE_LA_TIENDA = `(${AMBITO_ACCESO_TIENDA} AND ${DE_LA_TIENDA})`;
const PREDICADOS_ACCESO: Readonly<Record<string, readonly string[]>> = {
  'public.usuarios': [AMBITO_ACCESO, LEER_DE_LA_TIENDA, `(${AMBITO_ACCESO_TIENDA} AND ${DE_LA_TIENDA} AND ${ES_VENDEDOR})`],
  'public.sesiones': [AMBITO_ACCESO, `(${AMBITO_ACCESO_TIENDA} AND ${EXISTE_VENDEDOR_DE_LA_TIENDA('sesiones')})`],
  'public.enlaces_acceso': [AMBITO_ACCESO, `(${AMBITO_ACCESO_TIENDA} AND ${EXISTE_VENDEDOR_DE_LA_TIENDA('enlaces_acceso')})`],
  'public.intentos_ingreso': [AMBITO_ACCESO],
  'public.tiendas': [AMBITO_ACCESO],
};
/** Tablas del acceso (004: RLS habilitada y forzada); se revisan aunque no tengan `tienda_id`. */
const TABLAS_DEL_ACCESO = ['public.usuarios', 'public.sesiones', 'public.intentos_ingreso', 'public.enlaces_acceso'];
const sinEspacios = (texto: string | null) => (texto ?? '').replace(/\s+/g, ' ');

/** Predicados permitidos en `pgboss` (H-24), tal como los deparsea Postgres 18. */
const PREDICADO_TRABAJO_TIENDA = "((data ->> 'tiendaId'::text) = ((current_setting('app.tienda_id'::text))::uuid)::text)";
const PREDICADO_COLA = "(SESSION_USER = 'regalos_cola'::name)";
const ORDENES_TRABAJO_TIENDA = ['INSERT', 'SELECT'];

/** Tablas globales con política de tienda por su propia clave (no por `tienda_id`). */
const COLUMNA_TIENDA_GLOBAL: Readonly<Record<string, string>> = { 'public.tiendas': 'id' };

type Cliente = Parameters<Parameters<typeof conCliente>[1]>[0];

interface Politica {
  tabla: string;
  nombre: string;
  permisiva: boolean;
  orden: string;
  roles: string[];
  usando: string | null;
  comprobando: string | null;
}

interface TablaDeTienda {
  tabla: string;
  columna: string;
  rls: boolean;
  forzada: boolean;
}

interface RevisionPoliticas {
  tablasDeTienda: string[];
  /** Tablas de `pgboss` en las que app_tienda o app_plataforma pueden insertar. */
  tablasDeCola: string[];
  revisadas: string[];
  fallan: string[];
}

interface TablaDeCola {
  tabla: string;
  rls: boolean;
  forzada: boolean;
}

async function leerTablasDeTienda(c: Cliente): Promise<TablaDeTienda[]> {
  const { rows } = await c.query<TablaDeTienda>(
    `SELECT format('%I.%I', n.nspname, c.relname) AS tabla,
            COALESCE(a.attname, '') AS columna,
            c.relrowsecurity AS rls,
            c.relforcerowsecurity AS forzada
       FROM pg_class c
       JOIN pg_namespace n ON n.oid = c.relnamespace
       LEFT JOIN pg_attribute a ON a.attrelid = c.oid AND a.attname = 'tienda_id' AND a.attnum > 0 AND NOT a.attisdropped
      WHERE n.nspname = ANY($1)
        AND c.relkind IN ('r', 'p')
        AND (a.attname IS NOT NULL OR format('%I.%I', n.nspname, c.relname) = ANY($2))
      ORDER BY 1`,
    [ESQUEMAS, Object.keys(COLUMNA_TIENDA_GLOBAL)],
  );
  return rows.map((r) => ({ ...r, columna: COLUMNA_TIENDA_GLOBAL[r.tabla] ?? r.columna }));
}

async function leerTablasDelAcceso(c: Cliente): Promise<TablaDeCola[]> {
  const { rows } = await c.query<TablaDeCola>(
    `SELECT format('%I.%I', n.nspname, c.relname) AS tabla, c.relrowsecurity AS rls, c.relforcerowsecurity AS forzada
       FROM pg_class c JOIN pg_namespace n ON n.oid = c.relnamespace
      WHERE c.relkind IN ('r', 'p') AND format('%I.%I', n.nspname, c.relname) = ANY($1)
      ORDER BY 1`,
    [TABLAS_DEL_ACCESO],
  );
  return rows;
}

/** Tablas de `pgboss` en las que app_tienda o app_plataforma tienen INSERT (de tabla o de alguna columna). */
async function leerTablasDeCola(c: Cliente): Promise<TablaDeCola[]> {
  const { rows } = await c.query<TablaDeCola>(
    `SELECT format('%I.%I', n.nspname, c.relname) AS tabla,
            c.relrowsecurity AS rls,
            c.relforcerowsecurity AS forzada
       FROM pg_class c
       JOIN pg_namespace n ON n.oid = c.relnamespace
      WHERE n.nspname = 'pgboss'
        AND c.relkind IN ('r', 'p')
        AND (has_any_column_privilege('app_tienda', c.oid, 'INSERT') OR has_any_column_privilege('app_plataforma', c.oid, 'INSERT'))
      ORDER BY 1`,
  );
  return rows;
}

async function leerPoliticas(c: Cliente, esquemas: string[] = ESQUEMAS): Promise<Politica[]> {
  const { rows } = await c.query<Politica>(
    `SELECT format('%I.%I', schemaname, tablename) AS tabla,
            policyname AS nombre,
            permissive = 'PERMISSIVE' AS permisiva,
            cmd AS orden,
            roles::text[] AS roles,
            qual AS usando,
            with_check AS comprobando
       FROM pg_policies
      WHERE schemaname = ANY($1)
      ORDER BY 1, 2`,
    [esquemas],
  );
  return rows;
}

/** Fallos de una política permisiva de `pgboss`: rol permitido, orden permitido y predicado de la lista cerrada. */
function fallosDePoliticaCola(p: Politica): string[] {
  const id = `${p.tabla} · ${p.nombre} (${p.roles.join(', ')})`;
  const fallos: string[] = [];
  const esInsert = p.orden === 'INSERT';
  const exigir = (esperado: string, que: string) => {
    if (!esInsert && p.usando !== esperado) fallos.push(`${id}: USING ${que}: ${p.usando ?? '(vacío)'}`);
    const sinCheck = p.comprobando === null && !esInsert;
    if (!sinCheck && p.comprobando !== esperado) fallos.push(`${id}: WITH CHECK ${que}: ${p.comprobando ?? '(vacío)'}`);
  };
  if (p.roles.length !== 1) {
    fallos.push(`${id}: debe ir a un solo rol, no a ${p.roles.join(', ')}`);
    return fallos;
  }
  const [rol] = p.roles;
  if (rol === 'app_tienda') {
    if (!ORDENES_TRABAJO_TIENDA.includes(p.orden)) fallos.push(`${id}: app_tienda solo tiene INSERT o SELECT en la cola, no ${p.orden}`);
    else exigir(PREDICADO_TRABAJO_TIENDA, "no depende solo de app.tienda_id sobre data ->> 'tiendaId'");
  } else if (rol === 'app_plataforma') {
    exigir(PREDICADO_PLATAFORMA, "no es app.ambito = 'plataforma'");
  } else if (rol === 'regalos_cola') {
    exigir(PREDICADO_COLA, "no es session_user = 'regalos_cola'");
  } else {
    fallos.push(`${id}: rol no permitido en una política de la cola`);
  }
  return fallos;
}

async function revisarCola(c: Cliente): Promise<Pick<RevisionPoliticas, 'tablasDeCola' | 'revisadas' | 'fallan'>> {
  const tablas = await leerTablasDeCola(c);
  const politicas = await leerPoliticas(c, ['pgboss']);
  const fallan: string[] = [];

  for (const t of tablas) {
    if (!t.rls) fallan.push(`${t.tabla}: tabla de la cola sin RLS`);
    else if (!t.forzada) fallan.push(`${t.tabla}: tabla de la cola sin FORCE`);
    const insertaTienda = politicas.filter(
      (p) => p.tabla === t.tabla && p.permisiva && p.roles.includes('app_tienda') && ['INSERT', 'ALL'].includes(p.orden),
    );
    if (insertaTienda.length === 0) fallan.push(`${t.tabla}: tabla de la cola sin política de INSERT para app_tienda`);
  }
  for (const p of politicas) if (p.permisiva) fallan.push(...fallosDePoliticaCola(p));

  return {
    tablasDeCola: tablas.map((t) => t.tabla),
    revisadas: politicas.map((p) => `${p.tabla} · ${p.nombre}`),
    fallan,
  };
}

/** Fallos de una política permisiva: rol permitido y predicado de la lista cerrada. */
function fallosDePolitica(p: Politica, columnaTienda: string | undefined): string[] {
  const id = `${p.tabla} · ${p.nombre} (${p.roles.join(', ')})`;
  const fallos: string[] = [];
  // INSERT solo lleva WITH CHECK (obligatorio); las demás, USING y, si lo tienen, el mismo WITH CHECK.
  const esInsert = p.orden === 'INSERT';
  const exigir = (esperado: string, que: string) => {
    if (!esInsert && p.usando !== esperado) fallos.push(`${id}: USING ${que}: ${p.usando ?? '(vacío)'}`);
    const sinCheck = p.comprobando === null && !esInsert;
    if (!sinCheck && p.comprobando !== esperado) fallos.push(`${id}: WITH CHECK ${que}: ${p.comprobando ?? '(vacío)'}`);
  };
  if (p.roles.length !== 1) {
    fallos.push(`${id}: debe ir a un solo rol, no a ${p.roles.join(', ')}`);
    return fallos;
  }
  const [rol] = p.roles;
  if (rol === 'app_tienda') {
    if (columnaTienda === undefined) fallos.push(`${id}: app_tienda solo tiene políticas en tablas de tienda`);
    else exigir(PREDICADO_TIENDA(columnaTienda), `no depende solo de app.tienda_id sobre ${columnaTienda}`);
  } else if (rol === 'app_plataforma') {
    exigir(PREDICADO_PLATAFORMA, "no es app.ambito = 'plataforma'");
  } else if (rol === 'regalos_vistas' && p.tabla === 'public.tiendas') {
    exigir(PREDICADO_VISTAS, "no es estado = 'activa'");
  } else if (rol === 'app_acceso' && p.tabla in PREDICADOS_ACCESO) {
    const permitidos = (PREDICADOS_ACCESO[p.tabla] ?? []).filter((x) => x !== LEER_DE_LA_TIENDA || p.orden === 'SELECT');
    if (!esInsert && !permitidos.includes(sinEspacios(p.usando)))
      fallos.push(`${id}: USING no está en la lista cerrada de ${p.tabla}: ${sinEspacios(p.usando) || '(vacío)'}`);
    if (p.comprobando !== null && !permitidos.includes(sinEspacios(p.comprobando)))
      fallos.push(`${id}: WITH CHECK no está en la lista cerrada de ${p.tabla}: ${sinEspacios(p.comprobando)}`);
    if (esInsert && p.comprobando === null) fallos.push(`${id}: INSERT sin WITH CHECK`);
  } else {
    fallos.push(`${id}: rol no permitido en una política`);
  }
  return fallos;
}

async function revisarPoliticas(c: Cliente): Promise<RevisionPoliticas> {
  const tablas = await leerTablasDeTienda(c);
  const politicas = await leerPoliticas(c);
  const columnaDe = new Map(tablas.map((t) => [t.tabla, t.columna]));
  const fallan: string[] = [];

  for (const t of tablas) {
    if (!t.rls) fallan.push(`${t.tabla}: tabla de tienda sin RLS`);
    else if (!t.forzada) fallan.push(`${t.tabla}: tabla de tienda sin FORCE`);
    const deTienda = politicas.filter((p) => p.tabla === t.tabla && p.permisiva && p.roles.includes('app_tienda'));
    if (deTienda.length === 0) fallan.push(`${t.tabla}: tabla de tienda sin política para app_tienda`);
  }
  for (const p of politicas) if (p.permisiva) fallan.push(...fallosDePolitica(p, columnaDe.get(p.tabla)));
  for (const t of await leerTablasDelAcceso(c)) {
    if (!t.rls) fallan.push(`${t.tabla}: tabla del acceso sin RLS`);
    else if (!t.forzada) fallan.push(`${t.tabla}: tabla del acceso sin FORCE`);
  }
  const cola = await revisarCola(c);

  return {
    tablasDeTienda: tablas.map((t) => t.tabla),
    tablasDeCola: cola.tablasDeCola,
    revisadas: [...politicas.map((p) => `${p.tabla} · ${p.nombre}`), ...cola.revisadas],
    fallan: [...fallan, ...cola.fallan],
  };
}

/** Corre `preparar` como admin dentro de una transacción que siempre se revierte y revisa el catálogo resultante. */
function revisarConCambios(preparar: string[]): Promise<RevisionPoliticas> {
  return conCliente('admin', async (c) => {
    await c.query('BEGIN');
    try {
      for (const sentencia of preparar) await c.query(sentencia);
      return await revisarPoliticas(c);
    } finally {
      await c.query('ROLLBACK');
    }
  });
}

/** Tabla de tienda nueva con RLS forzada, para colgarle una política. */
const tablaNueva = (nombre: string) => [
  `CREATE TABLE public.${nombre} (id int, tienda_id uuid NOT NULL)`,
  `ALTER TABLE public.${nombre} ENABLE ROW LEVEL SECURITY`,
  `ALTER TABLE public.${nombre} FORCE ROW LEVEL SECURITY`,
];

describe.skipIf(!conBase)('H-27 · catálogo de políticas (pg_policies)', () => {
  beforeAll(prepararBase);
  afterAll(limpiarBase);

  it('con las migraciones reales: tiendas, notas_prueba y usuarios pasan y no hay otras formas de predicado', async () => {
    const r = await conCliente('admin', revisarPoliticas);
    expect(r.tablasDeTienda).toEqual(['public.notas_prueba', 'public.tiendas', 'public.usuarios']);
    expect(r.revisadas).toEqual(
      expect.arrayContaining([
        'public.notas_prueba · notas_prueba_tienda',
        'public.notas_prueba · notas_prueba_plataforma',
        'public.tiendas · tiendas_tienda',
        'public.tiendas · tiendas_plataforma',
        'public.tiendas · tiendas_vistas',
        'public.tiendas · tiendas_acceso',
        'public.usuarios · usuarios_tienda',
        'public.usuarios · usuarios_plataforma',
        'public.usuarios · usuarios_acceso',
        'public.usuarios · usuarios_acceso_tienda_leer',
        'public.usuarios · usuarios_acceso_tienda_crear',
        'public.usuarios · usuarios_acceso_tienda_cambiar',
        'public.sesiones · sesiones_acceso',
        'public.sesiones · sesiones_acceso_tienda',
        'public.intentos_ingreso · intentos_ingreso_acceso',
        'public.enlaces_acceso · enlaces_acceso_acceso',
        'public.enlaces_acceso · enlaces_acceso_tienda',
      ]),
    );
    expect(r.fallan, r.fallan.join('\n')).toEqual([]);
  });

  describe('H-24 · esquema pgboss', () => {
    it('con las migraciones reales: job_common con RLS forzada y políticas de la lista cerrada', async () => {
      const r = await conCliente('admin', revisarPoliticas);
      expect(r.tablasDeCola).toEqual(['pgboss.job_common']);
      expect(r.revisadas).toEqual(
        expect.arrayContaining([
          'pgboss.job_common · job_common_cola',
          'pgboss.job_common · job_common_tienda_insertar',
          'pgboss.job_common · job_common_tienda_leer',
          'pgboss.job_common · job_common_plataforma_insertar',
          'pgboss.job_common · job_common_plataforma_leer',
        ]),
      );
      expect(r.fallan, r.fallan.join('\n')).toEqual([]);
    });

    it('el INSERT de app_tienda depende de la tienda de la sesión (app.tienda_id) sobre data ->> tiendaId', async () => {
      const politicas = await conCliente('admin', (c) => leerPoliticas(c, ['pgboss']));
      const deTienda = politicas.filter((p) => p.tabla === 'pgboss.job_common' && p.roles.includes('app_tienda'));
      expect(deTienda.map((p) => [p.orden, p.permisiva]).sort()).toEqual([
        ['INSERT', true],
        ['SELECT', true],
      ]);
      const insertar = deTienda.find((p) => p.orden === 'INSERT');
      expect(insertar?.comprobando).toBe(PREDICADO_TRABAJO_TIENDA);
      expect(insertar?.comprobando).toContain("current_setting('app.tienda_id'::text)");
      expect(insertar?.comprobando).not.toMatch(/'app\.tienda_id'::text, true/);
      expect(deTienda.find((p) => p.orden === 'SELECT')?.usando).toBe(PREDICADO_TRABAJO_TIENDA);
    });

    it.each([
      ['sin FORCE', ['ALTER TABLE pgboss.job_common NO FORCE ROW LEVEL SECURITY'], 'pgboss.job_common: tabla de la cola sin FORCE'],
      ['sin RLS', ['ALTER TABLE pgboss.job_common DISABLE ROW LEVEL SECURITY'], 'pgboss.job_common: tabla de la cola sin RLS'],
      [
        'sin la política de INSERT de app_tienda',
        ['DROP POLICY job_common_tienda_insertar ON pgboss.job_common'],
        'pgboss.job_common: tabla de la cola sin política de INSERT para app_tienda',
      ],
      [
        'tabla nueva de pgboss con INSERT para app_tienda y sin RLS',
        ['CREATE TABLE pgboss.pol_cola (id int, data jsonb)', 'GRANT INSERT (data) ON pgboss.pol_cola TO app_tienda'],
        'pgboss.pol_cola: tabla de la cola sin RLS',
      ],
      [
        'tabla nueva de pgboss con INSERT para app_plataforma y RLS sin FORCE',
        [
          'CREATE TABLE pgboss.pol_cola (id int, data jsonb)',
          'GRANT INSERT ON pgboss.pol_cola TO app_plataforma',
          'ALTER TABLE pgboss.pol_cola ENABLE ROW LEVEL SECURITY',
        ],
        'pgboss.pol_cola: tabla de la cola sin FORCE',
      ],
    ])('falla con job_common o la cola %s', async (_caso, sentencias, esperado) => {
      const { fallan } = await revisarConCambios(sentencias);
      expect(fallan).toContain(esperado);
    });

    it.each([
      ['WITH CHECK (true)', 'CREATE POLICY mala ON pgboss.job_common FOR INSERT TO app_tienda WITH CHECK (true)', /mala \(app_tienda\): WITH CHECK .*: true$/],
      [
        'solo que exista tiendaId',
        "CREATE POLICY mala ON pgboss.job_common FOR INSERT TO app_tienda WITH CHECK (data ? 'tiendaId')",
        /mala \(app_tienda\): WITH CHECK no depende solo de app\.tienda_id/,
      ],
      [
        'missing_ok (current_setting con true)',
        "CREATE POLICY mala ON pgboss.job_common FOR INSERT TO app_tienda WITH CHECK ((data ->> 'tiendaId') = current_setting('app.tienda_id', true))",
        /mala \(app_tienda\): WITH CHECK .*'app\.tienda_id'::text, true/,
      ],
      [
        'sin forma canónica (sin ::uuid)',
        "CREATE POLICY mala ON pgboss.job_common FOR INSERT TO app_tienda WITH CHECK ((data ->> 'tiendaId') = current_setting('app.tienda_id'))",
        /mala \(app_tienda\): WITH CHECK/,
      ],
      [
        'sin distinguir mayúsculas',
        "CREATE POLICY mala ON pgboss.job_common FOR INSERT TO app_tienda WITH CHECK (lower(data ->> 'tiendaId') = (current_setting('app.tienda_id')::uuid)::text)",
        /mala \(app_tienda\): WITH CHECK/,
      ],
      [
        'otra clave de data',
        "CREATE POLICY mala ON pgboss.job_common FOR INSERT TO app_tienda WITH CHECK ((data ->> 'tienda') = (current_setting('app.tienda_id')::uuid)::text)",
        /mala \(app_tienda\): WITH CHECK/,
      ],
      [
        'el predicado correcto OR true',
        "CREATE POLICY mala ON pgboss.job_common FOR INSERT TO app_tienda WITH CHECK ((data ->> 'tiendaId') = (current_setting('app.tienda_id')::uuid)::text OR true)",
        /mala \(app_tienda\): WITH CHECK .* OR true/,
      ],
      [
        'SELECT con USING (true)',
        'CREATE POLICY mala ON pgboss.job_common FOR SELECT TO app_tienda USING (true)',
        /mala \(app_tienda\): USING .*: true$/,
      ],
      [
        'UPDATE con el predicado correcto',
        "CREATE POLICY mala ON pgboss.job_common FOR UPDATE TO app_tienda USING ((data ->> 'tiendaId') = (current_setting('app.tienda_id')::uuid)::text)",
        /mala \(app_tienda\): app_tienda solo tiene INSERT o SELECT en la cola, no UPDATE/,
      ],
      ['plataforma sin ámbito', 'CREATE POLICY mala ON pgboss.job_common FOR INSERT TO app_plataforma WITH CHECK (true)', /mala \(app_plataforma\): WITH CHECK no es app\.ambito/],
      ['regalos_cola sin session_user', 'CREATE POLICY mala ON pgboss.job_common TO regalos_cola USING (true)', /mala \(regalos_cola\): USING no es session_user/],
      ['política a PUBLIC', 'CREATE POLICY mala ON pgboss.job_common FOR SELECT USING (true)', /mala \(public\): rol no permitido en una política de la cola/],
      ['política a regalos_app', 'CREATE POLICY mala ON pgboss.job_common FOR SELECT TO regalos_app USING (true)', /mala \(regalos_app\): rol no permitido/],
      [
        'política a dos roles',
        "CREATE POLICY mala ON pgboss.job_common FOR INSERT TO app_tienda, app_publico WITH CHECK ((data ->> 'tiendaId') = (current_setting('app.tienda_id')::uuid)::text)",
        /mala \((app_tienda, app_publico|app_publico, app_tienda)\): debe ir a un solo rol/,
      ],
    ])('falla con una política mala en pgboss.job_common: %s', async (_caso, sentencia, motivo) => {
      const { fallan } = await revisarConCambios([sentencia]);
      expect(fallan.some((f) => f.startsWith('pgboss.job_common · mala') && motivo.test(f)), fallan.join('\n')).toBe(true);
    });

    it('una restrictiva en job_common no estorba', async () => {
      const { fallan } = await revisarConCambios([
        "CREATE POLICY recorte ON pgboss.job_common AS RESTRICTIVE FOR INSERT TO app_tienda WITH CHECK (name <> 'x')",
      ]);
      expect(fallan, fallan.join('\n')).toEqual([]);
    });
  });

  // Cada caso agrega UNA política mala a la tabla real `notas_prueba` (o a una tabla nueva) y espera un fallo que
  // la nombre. Todo dentro de una transacción revertida: la base queda como estaba.
  it.each([
    ['USING (true)', 'CREATE POLICY mala ON public.notas_prueba TO app_tienda USING (true)', /mala \(app_tienda\): USING .*: true$/],
    ['USING (NOT false)', 'CREATE POLICY mala ON public.notas_prueba TO app_tienda USING (NOT false)', /mala \(app_tienda\): USING .*: \(NOT false\)$/],
    [
      'IS NOT NULL a secas',
      "CREATE POLICY mala ON public.notas_prueba TO app_tienda USING (current_setting('app.tienda_id') IS NOT NULL)",
      /mala \(app_tienda\): USING .*IS NOT NULL/,
    ],
    ['tienda_id IS NOT NULL', 'CREATE POLICY mala ON public.notas_prueba TO app_tienda USING (tienda_id IS NOT NULL)', /mala \(app_tienda\): USING/],
    [
      'el predicado correcto OR true',
      "CREATE POLICY mala ON public.notas_prueba TO app_tienda USING (tienda_id = current_setting('app.tienda_id')::uuid OR true)",
      /mala \(app_tienda\): USING .* OR true/,
    ],
    [
      'missing_ok (current_setting con true)',
      "CREATE POLICY mala ON public.notas_prueba TO app_tienda USING (tienda_id = current_setting('app.tienda_id', true)::uuid)",
      /mala \(app_tienda\): USING .*'app\.tienda_id'::text, true/,
    ],
    [
      'otra variable de sesión',
      "CREATE POLICY mala ON public.notas_prueba TO app_tienda USING (tienda_id = current_setting('app.otra')::uuid)",
      /mala \(app_tienda\): USING/,
    ],
    [
      'comparación con otra columna',
      "CREATE POLICY mala ON public.notas_prueba TO app_tienda USING (id = current_setting('app.tienda_id')::uuid)",
      /mala \(app_tienda\): USING .*no depende solo de app\.tienda_id sobre tienda_id/,
    ],
    [
      'USING correcto con WITH CHECK (true)',
      "CREATE POLICY mala ON public.notas_prueba FOR INSERT TO app_tienda WITH CHECK (true)",
      /mala \(app_tienda\): WITH CHECK .*: true$/,
    ],
    [
      'UPDATE con WITH CHECK permisivo',
      "CREATE POLICY mala ON public.notas_prueba FOR UPDATE TO app_tienda USING (tienda_id = current_setting('app.tienda_id')::uuid) WITH CHECK (NOT false)",
      /mala \(app_tienda\): WITH CHECK .*: \(NOT false\)$/,
    ],
    ['política a PUBLIC', "CREATE POLICY mala ON public.notas_prueba USING (tienda_id = current_setting('app.tienda_id')::uuid)", /mala \(public\): rol no permitido/],
    ['política a app_publico', 'CREATE POLICY mala ON public.tiendas FOR SELECT TO app_publico USING (true)', /mala \(app_publico\): rol no permitido/],
    ['política a regalos_app', 'CREATE POLICY mala ON public.tiendas FOR SELECT TO regalos_app USING (true)', /mala \(regalos_app\): rol no permitido/],
    [
      'política a dos roles',
      "CREATE POLICY mala ON public.notas_prueba TO app_tienda, app_plataforma USING (tienda_id = current_setting('app.tienda_id')::uuid)",
      /mala \((app_tienda, app_plataforma|app_plataforma, app_tienda)\): debe ir a un solo rol/,
    ],
    ['plataforma sin ámbito', 'CREATE POLICY mala ON public.notas_prueba TO app_plataforma USING (true)', /mala \(app_plataforma\): USING no es app\.ambito/],
    ['vistas en otra tabla', "CREATE POLICY mala ON public.notas_prueba TO regalos_vistas USING (texto = 'x')", /mala \(regalos_vistas\): rol no permitido/],
    ['app_acceso en una tabla fuera de su lista', "CREATE POLICY mala ON public.notas_prueba TO app_acceso USING (current_setting('app.ambito') = 'acceso')", /mala \(app_acceso\): rol no permitido/],
    ['app_acceso con true', 'CREATE POLICY mala ON public.sesiones TO app_acceso USING (true) WITH CHECK (true)', /mala \(app_acceso\): USING no está en la lista cerrada de public\.sesiones/],
    [
      'app_acceso con el ámbito y un OR true',
      "CREATE POLICY mala ON public.intentos_ingreso TO app_acceso USING (current_setting('app.ambito') = 'acceso' OR true)",
      /mala \(app_acceso\): USING no está en la lista cerrada de public\.intentos_ingreso/,
    ],
    [
      'app_acceso con missing_ok',
      "CREATE POLICY mala ON public.usuarios FOR SELECT TO app_acceso USING (current_setting('app.ambito', true) = 'acceso')",
      /mala \(app_acceso\): USING no está en la lista cerrada de public\.usuarios/,
    ],
    [
      'app_acceso de tienda sin la tienda en usuarios',
      "CREATE POLICY mala ON public.usuarios FOR SELECT TO app_acceso USING (current_setting('app.ambito') = 'acceso-tienda')",
      /mala \(app_acceso\): USING no está en la lista cerrada de public\.usuarios/,
    ],
    [
      'app_acceso de tienda que escribe a cualquier rol',
      "CREATE POLICY mala ON public.usuarios FOR INSERT TO app_acceso WITH CHECK (current_setting('app.ambito') = 'acceso-tienda' AND tienda_id = current_setting('app.tienda_id')::uuid)",
      /mala \(app_acceso\): WITH CHECK no está en la lista cerrada de public\.usuarios: .*'acceso-tienda'.*tienda_id/,
    ],
    [
      'app_acceso con el ámbito de tienda en intentos_ingreso',
      "CREATE POLICY mala ON public.intentos_ingreso TO app_acceso USING (current_setting('app.ambito') = 'acceso-tienda')",
      /mala \(app_acceso\): USING no está en la lista cerrada de public\.intentos_ingreso/,
    ],
  ])('falla con una política mala: %s', async (_caso, sentencia, motivo) => {
    const { fallan } = await revisarConCambios([sentencia]);
    expect(fallan.some((f) => f.startsWith('public.') && motivo.test(f)), fallan.join('\n')).toBe(true);
  });

  it('falla con una tabla de tienda nueva sin política, sin FORCE o sin RLS, y nombra cada una', async () => {
    const { fallan } = await revisarConCambios([
      ...tablaNueva('pol_sin_politica'),
      'CREATE TABLE publico.pol_sin_rls (tienda_id uuid)',
      'CREATE TABLE public.pol_sin_force (tienda_id uuid)',
      'ALTER TABLE public.pol_sin_force ENABLE ROW LEVEL SECURITY',
    ]);
    expect(fallan).toEqual(
      expect.arrayContaining([
        'public.pol_sin_politica: tabla de tienda sin política para app_tienda',
        'publico.pol_sin_rls: tabla de tienda sin RLS',
        'public.pol_sin_force: tabla de tienda sin FORCE',
      ]),
    );
  });

  it('falla si una tabla del acceso pierde FORCE o RLS, aunque no tenga tienda_id', async () => {
    const { fallan } = await revisarConCambios([
      'ALTER TABLE public.sesiones NO FORCE ROW LEVEL SECURITY',
      'ALTER TABLE public.intentos_ingreso DISABLE ROW LEVEL SECURITY',
    ]);
    expect(fallan).toEqual(
      expect.arrayContaining(['public.sesiones: tabla del acceso sin FORCE', 'public.intentos_ingreso: tabla del acceso sin RLS']),
    );
  });

  it('una tabla de tienda nueva bien escrita pasa; una restrictiva no estorba', async () => {
    const { fallan, tablasDeTienda } = await revisarConCambios([
      ...tablaNueva('pol_correcta'),
      "CREATE POLICY pol_correcta_tienda ON public.pol_correcta TO app_tienda USING (tienda_id = current_setting('app.tienda_id')::uuid) WITH CHECK (tienda_id = current_setting('app.tienda_id')::uuid)",
      'CREATE POLICY pol_correcta_recorte ON public.pol_correcta AS RESTRICTIVE TO app_tienda USING (id > 0)',
    ]);
    expect(tablasDeTienda).toContain('public.pol_correcta');
    expect(fallan, fallan.join('\n')).toEqual([]);
  });

  it('una política FOR INSERT con el WITH CHECK correcto pasa', async () => {
    const { fallan } = await revisarConCambios([
      "CREATE POLICY buena_insert ON public.notas_prueba FOR INSERT TO app_tienda WITH CHECK (tienda_id = current_setting('app.tienda_id')::uuid)",
    ]);
    expect(fallan, fallan.join('\n')).toEqual([]);
  });
});
