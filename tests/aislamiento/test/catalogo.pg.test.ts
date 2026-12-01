// Spec 004 · T6 · CA-9: toda tabla de `public` y `publico` tiene RLS habilitada y forzada,
// salvo las de Drizzle y pg-boss (en sus propios esquemas) y las de la lista de globales sin RLS.
// Se lee el catálogo como admin; la autoprueba crea tablas defectuosas en una transacción revertida.
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { conCliente, hayBase, limpiarBase, prepararBase } from './apoyo.js';

const conBase = await hayBase();

/** Globales que no llevan RLS, con su justificación. Vacía en 004: `tiendas` es global pero con RLS. */
const TABLAS_SIN_RLS: readonly string[] = [];

const ESQUEMAS = ['public', 'publico'];

/** Spec 005 (CA-18): las cuatro tablas del acceso pasan esta prueba sin entrar en la lista de globales sin RLS. */
const TABLAS_DEL_ACCESO = ['public.usuarios', 'public.sesiones', 'public.intentos_ingreso', 'public.enlaces_acceso'];
/** Tabla de Drizzle si algún día se configura en `public` (hoy vive en el esquema `drizzle`). */
const DE_HERRAMIENTAS = ['public.__drizzle_migrations'];

/** El cliente `pg` que da el arnés (sin importar `pg` aquí: regla `regalos/aislamiento-db`). */
type Cliente = Parameters<Parameters<typeof conCliente>[1]>[0];

interface Revision {
  revisadas: string[];
  fallan: string[];
}

async function revisarCatalogo(c: Cliente): Promise<Revision> {
  const { rows } = await c.query<{ nombre: string; rls: boolean; forzada: boolean }>(
    `SELECT format('%I.%I', n.nspname, c.relname) AS nombre,
            c.relrowsecurity AS rls,
            c.relforcerowsecurity AS forzada
       FROM pg_class c
       JOIN pg_namespace n ON n.oid = c.relnamespace
      WHERE n.nspname = ANY($1)
        AND c.relkind IN ('r', 'p')
      ORDER BY 1`,
    [ESQUEMAS],
  );
  const exentas = new Set([...TABLAS_SIN_RLS, ...DE_HERRAMIENTAS]);
  const revisadas = rows.filter((r) => !exentas.has(r.nombre));
  const fallan = revisadas
    .filter((r) => !r.rls || !r.forzada)
    .map((r) => `${r.nombre} (${r.rls ? 'sin FORCE' : 'sin RLS'})`);
  return { revisadas: revisadas.map((r) => r.nombre), fallan };
}

describe.skipIf(!conBase)('CA-9 · catálogo: RLS habilitada y forzada', () => {
  beforeAll(prepararBase);
  afterAll(limpiarBase);

  it('la lista de globales sin RLS está vacía en 004', () => {
    expect(TABLAS_SIN_RLS).toEqual([]);
  });

  it('toda tabla de `public` y `publico` tiene RLS habilitada y forzada', async () => {
    const { revisadas, fallan } = await conCliente('admin', revisarCatalogo);
    expect(revisadas).toEqual(expect.arrayContaining(['public.tiendas', 'public.notas_prueba', ...TABLAS_DEL_ACCESO]));
    expect(fallan, `tablas sin RLS forzada: ${fallan.join(', ')}`).toEqual([]);
  });

  it.each(TABLAS_DEL_ACCESO)('CA-18: %s existe con RLS habilitada y forzada y no está entre las globales sin RLS', async (tabla) => {
    expect(TABLAS_SIN_RLS).not.toContain(tabla);
    const { revisadas, fallan } = await conCliente('admin', revisarCatalogo);
    expect(revisadas).toContain(tabla);
    expect(fallan.filter((f) => f.startsWith(`${tabla} `))).toEqual([]);
  });

  it('autoprueba: una tabla sin FORCE (o sin RLS) la hace fallar con su nombre', async () => {
    const { fallan } = await conCliente('admin', async (c) => {
      await c.query('BEGIN');
      try {
        await c.query('CREATE TABLE public.catalogo_sin_force (id int)');
        await c.query('ALTER TABLE public.catalogo_sin_force ENABLE ROW LEVEL SECURITY');
        await c.query('CREATE TABLE publico.catalogo_sin_rls (id int)');
        await c.query('CREATE TABLE public."Catalogo Forzada" (id int)');
        await c.query('ALTER TABLE public."Catalogo Forzada" ENABLE ROW LEVEL SECURITY');
        await c.query('ALTER TABLE public."Catalogo Forzada" FORCE ROW LEVEL SECURITY');
        return await revisarCatalogo(c);
      } finally {
        await c.query('ROLLBACK');
      }
    });
    expect(fallan).toContain('public.catalogo_sin_force (sin FORCE)');
    expect(fallan).toContain('publico.catalogo_sin_rls (sin RLS)');
    expect(fallan.join(' ')).not.toContain('Catalogo Forzada');
  });
});
