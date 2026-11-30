// Spec 004 · T5 · CA-8: un error dentro de un envoltorio revierte todo y conserva el `code` de Postgres;
// registrado con el logger de 003 tal como lo envuelve Drizzle, la línea trae codigo y ningún dato de tienda.
// Datos inventados (Ley 29733): T1 «Florería Rosa», T2 «Peluches Amor».
import { sql } from 'drizzle-orm';
import { describe, expect, it } from 'vitest';
import { crearLogger } from '@regalos/config';
import { crearContextoPlataforma, crearContextoTienda, enPlataforma, enPublico, enTienda } from '../src/index.js';
import { NOTA_T1, NOTA_T2, T1, T2, hayBase } from './arnes/index.js';
import { NOTA_NUEVA, NOTA_NUEVA_2, cadena, codigoPg, fallo, notasComoAdmin, usarBase } from './ayuda.js';

const conBase = await hayBase();

/** Registra el error con el logger de 003 (campo `error`) y devuelve la única línea escrita. */
function registrar(error: unknown): { texto: string; json: Record<string, unknown> } {
  const lineas: string[] = [];
  const log = crearLogger({ servicio: 'api', destino: { write: (l) => lineas.push(l) }, hora: () => '2026-11-30T00:00:00.000Z' });
  log.error('nota.no_guardada', { error });
  expect(lineas).toHaveLength(1);
  const texto = lineas[0] ?? '';
  return { texto, json: JSON.parse(texto) as Record<string, unknown> };
}

/** El `detail` de Postgres de la cadena del error, si lo hay (con RLS activa Postgres no lo entrega). */
function detalleDe(e: unknown): string | undefined {
  for (const x of cadena(e)) {
    const d = typeof x === 'object' && x !== null ? (x as { detail?: unknown }).detail : undefined;
    if (typeof d === 'string' && d !== '') return d;
  }
  return undefined;
}

const PROHIBIDOS = [T1.nombre, T2.nombre, T1.id, T2.id, NOTA_T1.id, NOTA_NUEVA, NOTA_NUEVA_2];

describe.skipIf(!conBase)('CA-8 · errores dentro de los envoltorios', () => {
  usarBase();

  it('enTienda: INSERT ajeno tras uno propio → 42501, se revierte el propio y el log no trae datos', async () => {
    const e = await fallo(
      enTienda(crearContextoTienda(T2.id), async (tx) => {
        await tx.execute(sql`INSERT INTO public.notas_prueba (id, tienda_id, texto) VALUES (${NOTA_NUEVA}, ${T2.id}, 'propia')`);
        // Los parámetros (id de T1 y su nombre) van al `message` de Drizzle: el log no debe mostrarlos.
        await tx.execute(
          sql`INSERT INTO public.notas_prueba (id, tienda_id, texto) VALUES (${NOTA_NUEVA_2}, ${T1.id}, ${T1.nombre})`,
        );
      }),
    );
    expect(codigoPg(e)).toBe('42501');
    expect((await notasComoAdmin()).map((f) => f.id)).toEqual([NOTA_T1.id, NOTA_T2.id]);

    const linea = registrar(e);
    expect(linea.json).toMatchObject({ nivel: 'error', servicio: 'api', evento: 'nota.no_guardada' });
    expect(linea.json.error).toEqual(expect.objectContaining({ codigo: '42501' }));
    for (const p of PROHIBIDOS) expect(linea.texto).not.toContain(p);
    expect(linea.texto).not.toMatch(/notas_prueba|INSERT|params/i);
  });

  it('enPlataforma: clave duplicada → 23505 conservado, se revierte todo y el log no trae datos ni detail', async () => {
    const e = await fallo(
      enPlataforma(crearContextoPlataforma('pruebas-db'), async (tx) => {
        await tx.execute(sql`INSERT INTO public.notas_prueba (id, tienda_id, texto) VALUES (${NOTA_NUEVA}, ${T1.id}, 'nueva')`);
        await tx.execute(sql`INSERT INTO public.notas_prueba (id, tienda_id, texto) VALUES (${NOTA_T1.id}, ${T1.id}, ${T1.nombre})`);
      }),
    );
    expect(codigoPg(e)).toBe('23505');
    // Con RLS activa para quien consulta, Postgres no entrega el `detail` de la clave duplicada (no se exige);
    // si alguna versión lo entregara, tampoco debe llegar al log.
    const detalle = detalleDe(e);
    expect((await notasComoAdmin()).map((f) => f.id)).toEqual([NOTA_T1.id, NOTA_T2.id]);

    const linea = registrar(e);
    expect(linea.json.error).toEqual(expect.objectContaining({ codigo: '23505' }));
    if (detalle !== undefined) expect(linea.texto).not.toContain(detalle);
    expect(linea.texto).not.toMatch(/Key \(|already exists|notas_prueba|INSERT|params/i);
    for (const p of PROHIBIDOS) expect(linea.texto).not.toContain(p);
  });

  it('enPublico: escritura prohibida → 42501 conservado y registrado con codigo', async () => {
    const e = await fallo(
      enPublico((tx) => tx.execute(sql`UPDATE public.tiendas SET nombre = ${T1.nombre} WHERE id = ${T1.id}`)),
    );
    expect(codigoPg(e)).toBe('42501');
    const linea = registrar(e);
    expect(linea.json.error).toEqual(expect.objectContaining({ codigo: '42501' }));
    for (const p of PROHIBIDOS) expect(linea.texto).not.toContain(p);
  });

  it('un error propio de la función sale tal cual (en la cadena) y revierte lo escrito', async () => {
    const propio = new Error('falla de la función');
    const e = await fallo(
      enTienda(crearContextoTienda(T1.id), async (tx) => {
        await tx.execute(sql`DELETE FROM public.notas_prueba WHERE id = ${NOTA_T1.id}`);
        throw propio;
      }),
    );
    expect(cadena(e)).toContain(propio);
    expect((await notasComoAdmin()).map((f) => f.id)).toEqual([NOTA_T1.id, NOTA_T2.id]);
  });

  it('un error de Postgres atrapado dentro de la función deja la transacción abortada: nada se confirma', async () => {
    const e = await fallo(
      enTienda(crearContextoTienda(T1.id), async (tx) => {
        await tx.execute(sql`DELETE FROM public.notas_prueba WHERE id = ${NOTA_T1.id}`);
        await tx.execute(sql`SELECT 1 / 0`).catch(() => undefined);
        return 'sigo';
      }),
    );
    // 25P02 al seguir, o el 22012 original: lo que importa es que no confirme el DELETE.
    expect(e).toBeInstanceOf(Error);
    expect((await notasComoAdmin()).map((f) => f.id)).toEqual([NOTA_T1.id, NOTA_T2.id]);
  });
});
