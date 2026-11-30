// Spec 004 · T5 · Conexiones del pool entre envoltorios: CA-3 (estado devuelto al pool), CA-5 (concurrencia),
// `tx` usado después de terminar (TransaccionTerminada) y comprobarConexion (/api/salud).
// Datos inventados (Ley 29733): T1, T2 y una nota por tienda.
import { sql } from 'drizzle-orm';
import { describe, expect, it } from 'vitest';
import {
  TransaccionTerminada,
  cerrarDb,
  comprobarConexion,
  crearContextoPlataforma,
  crearContextoTienda,
  enPlataforma,
  enPublico,
  enTienda,
  type Tx,
} from '../src/index.js';
import { NOTA_T1, NOTA_T2, T1, T2, hayBase } from './arnes/index.js';
import { cadena, estado, fallo, filas, hayEnCadena, usarBase, type EstadoSesion } from './ayuda.js';

const conBase = await hayBase();

/** Envoltorios a probar, cada uno con su contexto (creado al llamar: el esqueleto lanza). */
const ENVOLTORIOS: Record<string, <T>(fn: (tx: Tx) => Promise<T>) => Promise<T>> = {
  'enTienda(T1)': (fn) => enTienda(crearContextoTienda(T1.id), fn),
  'enPlataforma': (fn) => enPlataforma(crearContextoPlataforma('pruebas-db'), fn),
  'enPublico': (fn) => enPublico(fn),
};

const SIMULTANEOS = 10;

/** Corre `veces` envoltorios a la vez; cada uno retiene su conexión un momento para ocupar el pool. */
function aLaVez<T>(veces: number, correr: (i: number) => Promise<T>): Promise<T[]> {
  return Promise.all(Array.from({ length: veces }, (_, i) => correr(i)));
}

async function retener(tx: Tx): Promise<void> {
  await tx.execute(sql`SELECT pg_sleep(0.05)`);
}

/** Lo que ve un envoltorio posterior sobre una conexión ya usada: ni la tienda ni el ámbito anteriores. */
function limpio(e: EstadoSesion, rol: string): void {
  expect(e.sesion).toBe('regalos_app');
  expect(e.usuario).toBe(rol);
  expect(e.tienda ?? '', `app.tienda_id heredado en el pid ${e.pid}`).toBe('');
}

describe.skipIf(!conBase)('pool de conexiones', () => {
  usarBase('una vez');

  describe('CA-3 · la conexión vuelve al pool sin rol ni tienda', () => {
    for (const [nombre, envolver] of Object.entries(ENVOLTORIOS)) {
      it(`tras ${nombre} con éxito, enPublico y enPlataforma reutilizan la conexión limpia`, async () => {
        const usados = await aLaVez(SIMULTANEOS, () =>
          envolver(async (tx) => {
            await retener(tx);
            return (await estado(tx)).pid;
          }),
        );
        const publicos = await aLaVez(SIMULTANEOS, () =>
          enPublico(async (tx) => {
            await retener(tx);
            return estado(tx);
          }),
        );
        for (const e of publicos) limpio(e, 'app_publico');
        // Sin reutilización la prueba no diría nada: el pool debe devolver las mismas conexiones.
        expect(publicos.filter((e) => usados.includes(e.pid)).length).toBeGreaterThan(0);

        const plataformas = await aLaVez(SIMULTANEOS, () => enPlataforma(crearContextoPlataforma('pruebas-db'), estado));
        for (const e of plataformas) limpio(e, 'app_plataforma');
      });

      it(`tras ${nombre} con error de Postgres o de la función, la conexión siguiente está limpia`, async () => {
        const errores = await aLaVez(SIMULTANEOS, (i) =>
          fallo(
            envolver(async (tx) => {
              await retener(tx);
              if (i % 2 === 0) await tx.execute(sql`SELECT 1 / 0`);
              throw new Error('falla de la función');
            }),
          ),
        );
        expect(errores).toHaveLength(SIMULTANEOS);
        const publicos = await aLaVez(SIMULTANEOS, () =>
          enPublico(async (tx) => {
            await retener(tx);
            return estado(tx);
          }),
        );
        for (const e of publicos) limpio(e, 'app_publico');
        const tiendas = await aLaVez(SIMULTANEOS, () => enTienda(crearContextoTienda(T2.id), estado));
        for (const e of tiendas) expect(e).toMatchObject({ usuario: 'app_tienda', sesion: 'regalos_app', tienda: T2.id });
      });
    }

    it('tras enPlataforma, un enTienda no hereda el ámbito de plataforma', async () => {
      await aLaVez(SIMULTANEOS, () =>
        enPlataforma(crearContextoPlataforma('pruebas-db'), async (tx) => {
          await retener(tx);
        }),
      );
      const tiendas = await aLaVez(SIMULTANEOS, () => enTienda(crearContextoTienda(T1.id), estado));
      for (const e of tiendas) expect(e.ambito ?? '', `app.ambito heredado en el pid ${e.pid}`).not.toBe('plataforma');
      const publicos = await aLaVez(SIMULTANEOS, () => enPublico(estado));
      for (const e of publicos) expect(e.ambito ?? '').not.toBe('plataforma');
    });

    it('/api/salud: comprobarConexion sigue respondiendo true después de los envoltorios', async () => {
      await expect(comprobarConexion()).resolves.toBe(true);
    });
  });

  describe('CA-5 · 40 enTienda simultáneos alternando T1 y T2', () => {
    it('cada uno ve solo su fila y su tienda', async () => {
      const resultados = await aLaVez(40, (i) => {
        const tienda = i % 2 === 0 ? T1 : T2;
        return enTienda(crearContextoTienda(tienda.id), async (tx) => {
          await tx.execute(sql`SELECT pg_sleep(${(i % 5) / 100})`);
          const notas = await filas(tx, sql`SELECT id::text, tienda_id::text FROM public.notas_prueba ORDER BY id`);
          const tiendas = await filas(tx, sql`SELECT id::text FROM public.tiendas ORDER BY id`);
          const e = await estado(tx);
          return { esperada: tienda.id, notas, tiendas, ajuste: e.tienda };
        });
      });
      expect(resultados).toHaveLength(40);
      for (const r of resultados) {
        const nota = r.esperada === T1.id ? NOTA_T1 : NOTA_T2;
        expect(r).toEqual({
          esperada: r.esperada,
          notas: [{ id: nota.id, tienda_id: r.esperada }],
          tiendas: [{ id: r.esperada }],
          ajuste: r.esperada,
        });
      }
    });
  });

  describe('`tx` usado después de terminar', () => {
    for (const [nombre, envolver] of Object.entries(ENVOLTORIOS)) {
      it(`${nombre}: tras terminar bien, el tx guardado lanza TransaccionTerminada`, async () => {
        let escapado: Tx | undefined;
        await envolver(async (tx) => {
          escapado = tx;
        });
        if (!escapado) throw new Error('el envoltorio no llamó a la función');
        const tx = escapado;
        const e = await fallo(tx.execute(sql`SELECT 1 AS uno`));
        expect(hayEnCadena(e, TransaccionTerminada), String(e)).toBe(true);
      });

      it(`${nombre}: tras terminar con error, el tx guardado lanza TransaccionTerminada`, async () => {
        let escapado: Tx | undefined;
        await fallo(
          envolver(async (tx) => {
            escapado = tx;
            throw new Error('falla de la función');
          }),
        );
        if (!escapado) throw new Error('el envoltorio no llamó a la función');
        const tx = escapado;
        const e = await fallo(tx.execute(sql`SELECT 1 AS uno`));
        expect(hayEnCadena(e, TransaccionTerminada), String(e)).toBe(true);
      });
    }

    it('el tx de T1 guardado no lee nada mientras T2 usa el pool', async () => {
      let escapado: Tx | undefined;
      await enTienda(crearContextoTienda(T1.id), async (tx) => {
        escapado = tx;
      });
      if (!escapado) throw new Error('el envoltorio no llamó a la función');
      const tx = escapado;
      const intentos: unknown[] = [];
      await aLaVez(SIMULTANEOS, () =>
        enTienda(crearContextoTienda(T2.id), async (t2) => {
          const r = await tx.execute(sql`SELECT id::text FROM public.notas_prueba`).catch((e: unknown) => e);
          intentos.push(r);
          await retener(t2);
        }),
      );
      expect(intentos).toHaveLength(SIMULTANEOS);
      for (const r of intentos) expect(hayEnCadena(r, TransaccionTerminada), String(r)).toBe(true);
    });

    it('el tx guardado tampoco abre transacciones anidadas ni se usa con el constructor', async () => {
      let escapado: Tx | undefined;
      await enTienda(crearContextoTienda(T1.id), async (tx) => {
        escapado = tx;
      });
      if (!escapado) throw new Error('el envoltorio no llamó a la función');
      const tx = escapado;
      const anidada = await fallo(tx.transaction(async (t) => t.execute(sql`SELECT 1`)));
      expect(hayEnCadena(anidada, TransaccionTerminada), String(anidada)).toBe(true);
      const ejecutar = await fallo(tx.execute(sql`SELECT ${NOTA_T1.id}::uuid AS id`));
      expect(cadena(ejecutar).some((x) => x instanceof TransaccionTerminada)).toBe(true);
    });
  });

  describe('cerrarDb', () => {
    it('después de un envoltorio nuevo vuelve a conectar', async () => {
      await cerrarDb();
      await expect(enTienda(crearContextoTienda(T1.id), (tx) => filas(tx, sql`SELECT 1 AS uno`))).resolves.toEqual([
        { uno: 1 },
      ]);
      await expect(comprobarConexion()).resolves.toBe(true);
    });
  });
});
