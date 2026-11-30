// Spec 004 · Corrección de H-27 (A-7) · Catálogo de políticas (`pg_policies`), no solo el texto de las migraciones.
// Semgrep mira el SQL escrito; `USING (NOT false)`, `IS NOT NULL` o `… OR true` se le escapan. Aquí se lee lo que
// Postgres guardó (deparseado y normalizado) y se compara contra una lista cerrada de predicados permitidos:
//   - Tabla de tienda: toda tabla de `public`/`publico` con columna `tienda_id`, y `public.tiendas` (por `id`).
//     Debe tener RLS habilitada y forzada y al menos una política permisiva para `app_tienda`.
//   - Toda política permisiva que alcance a `app_tienda` (TO app_tienda) dice exactamente
//     `<columna> = current_setting('app.tienda_id')::uuid` en USING y en WITH CHECK (si lo tiene): sin
//     `missing_ok`, sin `true`, sin `NOT false`, sin `IS NOT NULL` a secas y sin nada añadido con OR.
//   - Las demás solo pueden ser la de `app_plataforma` (`app.ambito = 'plataforma'`) y la de `regalos_vistas`
//     sobre `tiendas` (`estado = 'activa'`). Ninguna política va a PUBLIC ni a otro rol.
// Las restrictivas solo recortan (se combinan con AND) y no se revisan. Agregar otra forma de predicado
// exige enmendar esta lista en una spec. La autoprueba crea políticas malas en una transacción revertida.
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { conCliente, hayBase, limpiarBase, prepararBase } from './apoyo.js';

const conBase = await hayBase();

const ESQUEMAS = ['public', 'publico'];

/** Predicados permitidos tal como los deparsea Postgres 18 (`pg_policies.qual` / `with_check`). */
const PREDICADO_TIENDA = (columna: string) => `(${columna} = (current_setting('app.tienda_id'::text))::uuid)`;
const PREDICADO_PLATAFORMA = "(current_setting('app.ambito'::text) = 'plataforma'::text)";
const PREDICADO_VISTAS = "(estado = 'activa'::text)";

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
  revisadas: string[];
  fallan: string[];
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

async function leerPoliticas(c: Cliente): Promise<Politica[]> {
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
    [ESQUEMAS],
  );
  return rows;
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

  return {
    tablasDeTienda: tablas.map((t) => t.tabla),
    revisadas: politicas.map((p) => `${p.tabla} · ${p.nombre}`),
    fallan,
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

  it('con las migraciones reales: tiendas y notas_prueba pasan y no hay otras formas de predicado', async () => {
    const r = await conCliente('admin', revisarPoliticas);
    expect(r.tablasDeTienda).toEqual(['public.notas_prueba', 'public.tiendas']);
    expect(r.revisadas).toEqual(
      expect.arrayContaining([
        'public.notas_prueba · notas_prueba_tienda',
        'public.notas_prueba · notas_prueba_plataforma',
        'public.tiendas · tiendas_tienda',
        'public.tiendas · tiendas_plataforma',
        'public.tiendas · tiendas_vistas',
      ]),
    );
    expect(r.fallan, r.fallan.join('\n')).toEqual([]);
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
