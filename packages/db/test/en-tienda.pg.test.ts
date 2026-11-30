// Spec 004 · T5 · `enTienda` contra Postgres real: CA-1 (CO-09), CA-2, CA-4 y comprobación antes del COMMIT.
// Datos inventados (Ley 29733): T1 «Florería Rosa», T2 «Peluches Amor», inexistente, una nota por tienda.
// Sin servidor en `desarrollo` queda omitida (no en verde); en otro entorno falla (arnés, hayBase).
import { eq, sql } from 'drizzle-orm';
import { describe, expect, it } from 'vitest';
import { ContextoAlterado, crearContextoTienda, enTienda, type ContextoTienda } from '../src/index.js';
import { INEXISTENTE, NOTA_T1, NOTA_T2, T1, T2, conectarComo, hayBase } from './arnes/index.js';
import {
  NOTA_NUEVA,
  afectadas,
  codigoPg,
  estado,
  fallo,
  filas,
  hayEnCadena,
  notasComoAdmin,
  tablaNotas,
  tiendasComoAdmin,
  usarBase,
} from './ayuda.js';

const conBase = await hayBase();

const ctx = (id: string) => crearContextoTienda(id);
const SELECT_NOTA_T1 = sql`SELECT id::text, texto FROM public.notas_prueba WHERE id = ${NOTA_T1.id}`;
const SELECT_NOTAS = sql`SELECT id::text, tienda_id::text FROM public.notas_prueba ORDER BY id`;
const SELECT_TIENDAS = sql`SELECT id::text, nombre FROM public.tiendas ORDER BY id`;

describe.skipIf(!conBase)('enTienda', () => {
  usarBase();

  describe('sesión dentro del envoltorio', () => {
    it('corre como app_tienda, entra como regalos_app y fija app.tienda_id con la tienda del contexto', async () => {
      const e = await enTienda(ctx(T1.id), estado);
      expect(e).toMatchObject({ usuario: 'app_tienda', sesion: 'regalos_app', tienda: T1.id });
    });

    it('devuelve lo que devuelve la función', async () => {
      await expect(enTienda(ctx(T2.id), async () => ({ ok: 42 }))).resolves.toEqual({ ok: 42 });
    });
  });

  describe('CA-1 (CO-09) · lectura entre tiendas', () => {
    it('T2 busca por id la nota de T1 → 0 filas sin error; T1 → 1 fila', async () => {
      await expect(enTienda(ctx(T2.id), (tx) => filas(tx, SELECT_NOTA_T1))).resolves.toEqual([]);
      await expect(enTienda(ctx(T1.id), (tx) => filas(tx, SELECT_NOTA_T1))).resolves.toEqual([
        { id: NOTA_T1.id, texto: NOTA_T1.texto },
      ]);
    });

    it('la tienda inexistente ve lo mismo que T2: 0 filas sin error', async () => {
      await expect(enTienda(ctx(INEXISTENTE), (tx) => filas(tx, SELECT_NOTA_T1))).resolves.toEqual([]);
      await expect(enTienda(ctx(INEXISTENTE), (tx) => filas(tx, SELECT_NOTAS))).resolves.toEqual([]);
      await expect(enTienda(ctx(INEXISTENTE), (tx) => filas(tx, SELECT_TIENDAS))).resolves.toEqual([]);
    });

    it('sin filtro, cada tienda ve solo su nota', async () => {
      await expect(enTienda(ctx(T1.id), (tx) => filas(tx, SELECT_NOTAS))).resolves.toEqual([
        { id: NOTA_T1.id, tienda_id: T1.id },
      ]);
      await expect(enTienda(ctx(T2.id), (tx) => filas(tx, SELECT_NOTAS))).resolves.toEqual([
        { id: NOTA_T2.id, tienda_id: T2.id },
      ]);
    });

    it('con el constructor de Drizzle (tablaDeTienda), T2 no ve la nota de T1', async () => {
      const notas = await tablaNotas();
      const buscar = (c: ContextoTienda) =>
        enTienda(c, (tx) => tx.select({ id: notas.id }).from(notas).where(eq(notas.id, NOTA_T1.id)));
      await expect(buscar(ctx(T2.id))).resolves.toEqual([]);
      await expect(buscar(ctx(T1.id))).resolves.toEqual([{ id: NOTA_T1.id }]);
    });

    it('en `tiendas` cada tienda ve solo la suya (también la suspendida)', async () => {
      await expect(enTienda(ctx(T1.id), (tx) => filas(tx, SELECT_TIENDAS))).resolves.toEqual([
        { id: T1.id, nombre: T1.nombre },
      ]);
      await expect(enTienda(ctx(T2.id), (tx) => filas(tx, SELECT_TIENDAS))).resolves.toEqual([
        { id: T2.id, nombre: T2.nombre },
      ]);
      await expect(
        enTienda(ctx(T2.id), (tx) => filas(tx, sql`SELECT id FROM public.tiendas WHERE id = ${T1.id}`)),
      ).resolves.toEqual([]);
    });
  });

  describe('CA-2 · escritura entre tiendas', () => {
    it('T2 hace UPDATE sobre la nota de T1 → 0 filas afectadas y T1 intacta', async () => {
      const n = await enTienda(ctx(T2.id), (tx) =>
        afectadas(tx, sql`UPDATE public.notas_prueba SET texto = 'cambiada' WHERE id = ${NOTA_T1.id}`),
      );
      expect(n).toBe(0);
      expect(await notasComoAdmin()).toContainEqual({ id: NOTA_T1.id, tienda_id: T1.id, texto: NOTA_T1.texto });
    });

    it('T2 hace UPDATE sin filtro → solo cambia la suya', async () => {
      const n = await enTienda(ctx(T2.id), (tx) => afectadas(tx, sql`UPDATE public.notas_prueba SET texto = 'cambiada'`));
      expect(n).toBe(1);
      const notas = await notasComoAdmin();
      expect(notas).toContainEqual({ id: NOTA_T1.id, tienda_id: T1.id, texto: NOTA_T1.texto });
      expect(notas).toContainEqual({ id: NOTA_T2.id, tienda_id: T2.id, texto: 'cambiada' });
    });

    it('T2 no puede mover su nota a T1 (UPDATE de tienda_id) → 42501', async () => {
      const e = await fallo(
        enTienda(ctx(T2.id), (tx) =>
          afectadas(tx, sql`UPDATE public.notas_prueba SET tienda_id = ${T1.id} WHERE id = ${NOTA_T2.id}`),
        ),
      );
      expect(codigoPg(e)).toBe('42501');
      expect(await notasComoAdmin()).toContainEqual({ id: NOTA_T2.id, tienda_id: T2.id, texto: NOTA_T2.texto });
    });

    it('T2 hace DELETE sobre la nota de T1 → 0 filas afectadas y T1 intacta', async () => {
      const n = await enTienda(ctx(T2.id), (tx) => afectadas(tx, sql`DELETE FROM public.notas_prueba WHERE id = ${NOTA_T1.id}`));
      expect(n).toBe(0);
      expect((await notasComoAdmin()).map((f) => f.id)).toEqual([NOTA_T1.id, NOTA_T2.id]);
    });

    it('con el constructor de Drizzle, UPDATE y DELETE de T2 sobre T1 → 0 filas afectadas', async () => {
      const notas = await tablaNotas();
      const r = await enTienda(ctx(T2.id), async (tx) => ({
        actualizadas: (await tx.update(notas).set({ texto: 'cambiada' }).where(eq(notas.id, NOTA_T1.id))).rowCount,
        borradas: (await tx.delete(notas).where(eq(notas.id, NOTA_T1.id))).rowCount,
      }));
      expect(r).toEqual({ actualizadas: 0, borradas: 0 });
      expect(await notasComoAdmin()).toContainEqual({ id: NOTA_T1.id, tienda_id: T1.id, texto: NOTA_T1.texto });
    });

    it('T2 hace INSERT con tienda_id de T1 → code 42501 y nada insertado', async () => {
      const e = await fallo(
        enTienda(ctx(T2.id), (tx) =>
          tx.execute(sql`INSERT INTO public.notas_prueba (id, tienda_id, texto) VALUES (${NOTA_NUEVA}, ${T1.id}, 'ajena')`),
        ),
      );
      expect(codigoPg(e)).toBe('42501');
      expect((await notasComoAdmin()).map((f) => f.id)).toEqual([NOTA_T1.id, NOTA_T2.id]);
    });

    it('T2 hace INSERT con su propio tienda_id → queda guardada', async () => {
      await enTienda(ctx(T2.id), (tx) =>
        tx.execute(sql`INSERT INTO public.notas_prueba (id, tienda_id, texto) VALUES (${NOTA_NUEVA}, ${T2.id}, 'propia')`),
      );
      expect(await notasComoAdmin()).toContainEqual({ id: NOTA_NUEVA, tienda_id: T2.id, texto: 'propia' });
    });

    it('T2 no modifica la fila de T1 en `tiendas`', async () => {
      await enTienda(ctx(T2.id), (tx) =>
        tx.execute(sql`UPDATE public.tiendas SET nombre = 'cambiada' WHERE id = ${T1.id}`),
      ).catch((e: unknown) => {
        // Sin permiso de UPDATE sobre `tiendas` también vale: lo que importa es que T1 no cambie.
        expect(codigoPg(e)).toBe('42501');
      });
      expect(await tiendasComoAdmin()).toContainEqual({ id: T1.id, nombre: T1.nombre, estado: T1.estado });
    });
  });

  describe('CA-4 · app_tienda sin app.tienda_id (conexión cruda de regalos_app)', () => {
    const consultas = {
      SELECT: 'SELECT * FROM public.notas_prueba',
      'SELECT por id': `SELECT * FROM public.notas_prueba WHERE id = '${NOTA_T1.id}'`,
      UPDATE: "UPDATE public.notas_prueba SET texto = 'x'",
      DELETE: 'DELETE FROM public.notas_prueba',
      INSERT: `INSERT INTO public.notas_prueba (id, tienda_id, texto) VALUES ('${NOTA_NUEVA}', '${T1.id}', 'x')`,
      'SELECT de tiendas': 'SELECT * FROM public.tiendas',
    };
    const preparaciones = {
      ausente: [] as string[],
      vacío: ["SELECT set_config('app.tienda_id', '', true)"],
      'no es UUID': ["SELECT set_config('app.tienda_id', 'no-es-uuid', true)"],
    };

    for (const [nombreAjuste, ajuste] of Object.entries(preparaciones)) {
      for (const [nombreConsulta, consulta] of Object.entries(consultas)) {
        it(`${nombreConsulta} con app.tienda_id ${nombreAjuste} falla y nunca devuelve filas`, async () => {
          // Conexión nueva en cada caso: un set_config previo deja definida la variable en la sesión.
          const c = await conectarComo('app');
          try {
            await c.query('BEGIN');
            await c.query('SET LOCAL ROLE app_tienda');
            for (const q of ajuste) await c.query(q);
            const e = await fallo(c.query(consulta));
            expect(e).toBeInstanceOf(Error);
            await c.query('ROLLBACK');
          } finally {
            await c.end();
          }
          expect((await notasComoAdmin()).map((f) => f.id)).toEqual([NOTA_T1.id, NOTA_T2.id]);
        });
      }
    }

    it('un contexto forjado con tiendaId vacío o inválido no devuelve filas', async () => {
      for (const tiendaId of ['', 'no-es-uuid', `${T1.id}' OR true --`]) {
        const forjado = { tiendaId } as unknown as ContextoTienda;
        const r = await enTienda(forjado, (tx) => filas(tx, SELECT_NOTAS)).catch((e: unknown) => e);
        expect(Array.isArray(r) ? r : [], `tiendaId ${JSON.stringify(tiendaId)}`).toEqual([]);
      }
    });
  });

  describe('comprobación antes del COMMIT (plan, Riesgos: escalada dentro del envoltorio)', () => {
    const alteraciones = {
      'SET LOCAL ROLE app_plataforma': sql`SET LOCAL ROLE app_plataforma`,
      'SET LOCAL ROLE app_publico': sql`SET LOCAL ROLE app_publico`,
      'RESET ROLE': sql`RESET ROLE`,
      'set_config de otra tienda': sql`SELECT set_config('app.tienda_id', ${T1.id}, true)`,
      'set_config vacío': sql`SELECT set_config('app.tienda_id', '', true)`,
    };

    for (const [nombre, alterar] of Object.entries(alteraciones)) {
      it(`${nombre} dentro de enTienda(T2) → ContextoAlterado y se revierte lo escrito`, async () => {
        const e = await fallo(
          enTienda(ctx(T2.id), async (tx) => {
            await tx.execute(
              sql`INSERT INTO public.notas_prueba (id, tienda_id, texto) VALUES (${NOTA_NUEVA}, ${T2.id}, 'antes')`,
            );
            await tx.execute(alterar);
            return 'confirmado';
          }),
        );
        expect(hayEnCadena(e, ContextoAlterado), String(e)).toBe(true);
        expect((await notasComoAdmin()).map((f) => f.id)).toEqual([NOTA_T1.id, NOTA_T2.id]);
      });
    }

    it('el mensaje de ContextoAlterado no lleva ids ni nombres de tienda', async () => {
      const e = await fallo(enTienda(ctx(T2.id), (tx) => tx.execute(sql`SELECT set_config('app.tienda_id', ${T1.id}, true)`)));
      expect(hayEnCadena(e, ContextoAlterado)).toBe(true);
      const mensaje = (e as Error).message;
      for (const prohibido of [T1.id, T2.id, T1.nombre, T2.nombre]) expect(mensaje).not.toContain(prohibido);
    });
  });
});
