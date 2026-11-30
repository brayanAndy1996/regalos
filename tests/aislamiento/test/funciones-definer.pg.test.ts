// Spec 004 · T17 · H-32 (B-5): ninguna función ni procedimiento de los esquemas de la aplicación es
// `SECURITY DEFINER` (`pg_proc.prosecdef`), salvo las que declare el ADR 0019. El ADR lo prohíbe sin
// excepciones, así que la lista está vacía. Es la red de catálogo detrás de semgrep, que se evade por forma
// (`SECURITY/**/DEFINER`, `SECURITY -- …\nDEFINER`, `ALTER FUNCTION … SECURITY DEFINER`).
// Se lee el catálogo como admin; la autoprueba crea funciones malas en una transacción que se revierte.
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { conCliente, hayBase, limpiarBase, prepararBase } from './apoyo.js';

const conBase = await hayBase();

/** Funciones `SECURITY DEFINER` que declara el ADR 0019 (forma `esquema.nombre(argumentos)`). Vacía: las prohíbe. */
const DEFINER_DECLARADAS: readonly string[] = [];

/** El cliente `pg` que da el arnés (sin importar `pg` aquí: regla `regalos/aislamiento-db`). */
type Cliente = Parameters<Parameters<typeof conCliente>[1]>[0];

interface Revision {
  /** Esquemas con al menos una función revisada. */
  esquemas: string[];
  fallan: string[];
}

/**
 * Todas las funciones y procedimientos fuera de los esquemas del sistema (`pg_catalog`, `information_schema`,
 * `pg_toast*`), incluidos `public`, `publico`, `drizzle`, `pgboss` y cualquier esquema nuevo. Se excluyen solo
 * las que pertenecen a una extensión (hoy no hay ninguna instalada).
 */
async function revisarFunciones(c: Cliente): Promise<Revision> {
  const { rows } = await c.query<{ esquema: string; firma: string; definer: boolean }>(
    `SELECT n.nspname AS esquema,
            format('%I.%s', n.nspname, regexp_replace(p.oid::regprocedure::text, '^.*?([^.]+\\(.*\\))$', '\\1')) AS firma,
            p.prosecdef AS definer
       FROM pg_proc p
       JOIN pg_namespace n ON n.oid = p.pronamespace
      WHERE n.nspname NOT IN ('pg_catalog', 'information_schema')
        AND n.nspname NOT LIKE 'pg\\_toast%'
        AND NOT EXISTS (
              SELECT 1 FROM pg_depend d
               WHERE d.classid = 'pg_proc'::regclass AND d.objid = p.oid AND d.deptype = 'e')
      ORDER BY 2`,
  );
  const declaradas = new Set(DEFINER_DECLARADAS);
  const fallan = rows.filter((r) => r.definer && !declaradas.has(r.firma)).map((r) => r.firma);
  return { esquemas: [...new Set(rows.map((r) => r.esquema))], fallan };
}

describe.skipIf(!conBase)('H-32 · catálogo: ninguna función SECURITY DEFINER', () => {
  beforeAll(prepararBase);
  afterAll(limpiarBase);

  it('el ADR 0019 no declara ninguna función SECURITY DEFINER', () => {
    expect(DEFINER_DECLARADAS).toEqual([]);
  });

  it('con las migraciones reales, ninguna función de la aplicación es SECURITY DEFINER', async () => {
    const { esquemas, fallan } = await conCliente('admin', revisarFunciones);
    // Si pg-boss está instalado, sus funciones se revisan (la consulta no se queda vacía sin decirlo).
    expect(esquemas.every((e) => !e.startsWith('pg_') && e !== 'information_schema')).toBe(true);
    expect(fallan, `funciones SECURITY DEFINER: ${fallan.join(', ')}`).toEqual([]);
  });

  it('autoprueba: una función o procedimiento SECURITY DEFINER la hace fallar con su firma', async () => {
    const { fallan } = await conCliente('admin', async (c) => {
      await c.query('BEGIN');
      try {
        // Las formas que semgrep no ve (B-5) y las directas, en `public`, `publico` y un esquema nuevo con comillas.
        await c.query(`CREATE FUNCTION public.h32_definer() RETURNS int LANGUAGE sql SECURITY/**/DEFINER AS 'select 1'`);
        await c.query(`CREATE FUNCTION publico.h32_comentario(t text) RETURNS int LANGUAGE sql SECURITY -- oculto
                       DEFINER AS 'select 1'`);
        await c.query(`CREATE FUNCTION public.h32_alterada(a int, b uuid) RETURNS int LANGUAGE sql AS 'select 1'`);
        await c.query(`ALTER FUNCTION public.h32_alterada(int, uuid) SECURITY DEFINER`);
        await c.query(`CREATE PROCEDURE public.h32_proc() LANGUAGE sql SECURITY DEFINER AS 'select 1'`);
        await c.query(`CREATE SCHEMA "H32 Nuevo"`);
        await c.query(`CREATE FUNCTION "H32 Nuevo"."Rara"() RETURNS int LANGUAGE sql SECURITY DEFINER AS 'select 1'`);
        // Una SECURITY INVOKER (la de siempre) no debe aparecer.
        await c.query(`CREATE FUNCTION public.h32_invoker() RETURNS int LANGUAGE sql SECURITY INVOKER AS 'select 1'`);
        return await revisarFunciones(c);
      } finally {
        await c.query('ROLLBACK');
      }
    });
    expect(fallan).toEqual(
      expect.arrayContaining([
        'public.h32_definer()',
        'publico.h32_comentario(text)',
        'public.h32_alterada(integer,uuid)',
        'public.h32_proc()',
        '"H32 Nuevo"."Rara"()',
      ]),
    );
    expect(fallan.join(' ')).not.toContain('h32_invoker');
    // La transacción se revirtió: el catálogo real vuelve a estar limpio.
    const despues = await conCliente('admin', revisarFunciones);
    expect(despues.fallan).toEqual([]);
  });
});
