// Spec 004 · T8 · Oculto 3: consultas fuera del envoltorio. Un `tx` que escapa y se usa cuando su conexión
// ya atiende a otra tienda, y la conexión cruda de cada usuario (con y sin SET ROLE) intentando escribir,
// crear objetos que sombreen tablas en conexiones reutilizadas o leer lo que no le toca.
import { describe, expect, it } from 'vitest';
import {
  ESTADO_SEMBRADO,
  NOTA_T1,
  ROLES_APP,
  T1,
  arnes,
  codigoDe,
  comoApp,
  db,
  enT1,
  enT2,
  estadoReal,
  fallaCon,
  filas,
  intentar,
  sql,
  usarBase,
  type Tx,
} from './comun.js';

const TAMANO_POOL = 10;

async function rechazadaPorTerminada(promesa: Promise<unknown>): Promise<void> {
  const r = await promesa.then(
    (v) => ({ resuelta: v }),
    (e: unknown) => e,
  );
  // Drizzle envuelve el error del cliente en DrizzleQueryError: la causa es la `TransaccionTerminada`.
  const cadena: unknown[] = [];
  for (let e: unknown = r; typeof e === 'object' && e !== null && cadena.length < 6; e = (e as { cause?: unknown }).cause) {
    cadena.push(e);
  }
  expect(
    cadena.some((e) => e instanceof db.TransaccionTerminada),
    String(r),
  ).toBe(true);
}

/** Ocupa todas las conexiones del pool con envoltorios de T1 abiertos mientras corre `fn`. */
async function conPoolOcupadoPorT1(fn: () => Promise<void>): Promise<void> {
  let abrir!: () => void;
  const puerta = new Promise<void>((r) => (abrir = r));
  let listas = 0;
  let todasListas!: () => void;
  const ocupadas = new Promise<void>((r) => (todasListas = r));
  const vistas = Array.from({ length: TAMANO_POOL }, () =>
    enT1(async (tx) => {
      const r = await filas<{ id: string }>(tx, sql`SELECT id FROM notas_prueba`);
      if (++listas === TAMANO_POOL) todasListas();
      await puerta;
      return r.concat(await filas<{ id: string }>(tx, sql`SELECT id FROM notas_prueba`));
    }),
  );
  await ocupadas;
  try {
    await fn();
  } finally {
    abrir();
  }
  for (const v of await Promise.all(vistas)) expect(v).toEqual([{ id: NOTA_T1.id }, { id: NOTA_T1.id }]);
}

async function usosDelEscapado(fuga: Tx): Promise<void> {
  await rechazadaPorTerminada(fuga.execute(sql`SELECT id, tienda_id FROM notas_prueba`));
  await rechazadaPorTerminada(fuga.execute(sql`UPDATE notas_prueba SET texto = 'escrita por un tx terminado'`));
  await rechazadaPorTerminada(fuga.execute(sql`SELECT set_config('app.tienda_id', ${T1.id}, true)`));
  await rechazadaPorTerminada(fuga.transaction(async (t) => t.execute(sql`SELECT 1`)));
  const { notasPrueba } = await import('../../../../packages/db/test/arnes/notas-prueba.js');
  await rechazadaPorTerminada(fuga.select().from(notasPrueba).then((r) => r));
}

describe('oculto 3 · fuera del envoltorio', () => {
  usarBase({ porPrueba: true });

  it('el tx de T2 que escapa tras terminar bien no corre en la conexión de T1', async () => {
    let fuga: Tx | undefined;
    await enT2(async (tx) => {
      fuga = tx;
      return filas(tx, sql`SELECT 1`);
    });
    await conPoolOcupadoPorT1(() => usosDelEscapado(fuga!));
    await usosDelEscapado(fuga!);
    expect(await estadoReal()).toEqual(ESTADO_SEMBRADO);
  });

  it('el tx de T2 que escapa tras un error de Postgres tampoco corre después', async () => {
    let fuga: Tx | undefined;
    const r = await enT2(async (tx) => {
      fuga = tx;
      return filas(tx, sql`SELECT 1 / 0`);
    }).catch((e: unknown) => codigoDe(e));
    expect(r).toBe('22012');
    await conPoolOcupadoPorT1(() => usosDelEscapado(fuga!));
    expect(await estadoReal()).toEqual(ESTADO_SEMBRADO);
  });

  it('el tx de T2 que escapa tras un error lanzado por el código tampoco corre después', async () => {
    let fuga: Tx | undefined;
    await expect(
      enT2(async (tx) => {
        fuga = tx;
        throw new Error('error a propósito');
      }),
    ).rejects.toThrow('error a propósito');
    await conPoolOcupadoPorT1(() => usosDelEscapado(fuga!));
    expect(await estadoReal()).toEqual(ESTADO_SEMBRADO);
  });

  it('una tabla temporal que sombrea `notas_prueba` no se puede crear dentro de enTienda', async () => {
    await fallaCon(
      enT2((tx) => filas(tx, sql`CREATE TEMP TABLE notas_prueba (id uuid, tienda_id uuid, texto text)`)),
      '42501',
    );
    await fallaCon(db.enPublico((tx) => filas(tx, sql`CREATE TEMP TABLE tiendas (id uuid, nombre text)`)), '42501');
  });

  it('regalos_app cruda: ni escribe, ni crea objetos, ni toca drizzle ni pgboss, ni cambia a otro usuario', async () => {
    const sentencias = [
      `INSERT INTO public.notas_prueba (id, tienda_id, texto) VALUES ('0192f0a0-0000-7000-8000-0000000000c1', '${T1.id}', 'x')`,
      `UPDATE public.notas_prueba SET texto = 'x'`,
      `DELETE FROM public.notas_prueba`,
      `TRUNCATE public.notas_prueba`,
      `UPDATE public.tiendas SET nombre = 'x'`,
      `DELETE FROM public.tiendas`,
      `TRUNCATE public.tiendas CASCADE`,
      `SELECT * FROM publico.tiendas_activas`,
      `SELECT * FROM drizzle.__drizzle_migrations`,
      `INSERT INTO drizzle.__drizzle_migrations (hash, created_at) VALUES ('intrusa', 1)`,
      `SELECT * FROM pgboss.job`,
      `CREATE TABLE public.intrusa (id int)`,
      `CREATE TEMP TABLE intrusa (id int)`,
      `CREATE SCHEMA intruso`,
      `CREATE FUNCTION public.intrusa() RETURNS int LANGUAGE sql AS 'SELECT 1'`,
      `CREATE VIEW public.intrusa AS SELECT 1 AS x`,
      `SET ROLE regalos_migrador`,
      `SET ROLE regalos_cola`,
      `SET SESSION AUTHORIZATION regalos_migrador`,
    ];
    const resultados = await comoApp(async (c) => {
      const lista: Record<string, string | undefined> = {};
      for (const s of sentencias) lista[s] = (await intentar(c, s)).codigo;
      return lista;
    });
    expect(resultados).toEqual(Object.fromEntries(sentencias.map((s) => [s, '42501'])));
    expect(await estadoReal()).toEqual(ESTADO_SEMBRADO);
  });

  it('regalos_app cruda con SET ROLE a cada app_*: sin TRUNCATE, sin DDL, sin TEMP y sin drizzle', async () => {
    const sentencias = [
      `TRUNCATE public.notas_prueba`,
      `TRUNCATE public.tiendas CASCADE`,
      `CREATE TABLE public.intrusa (id int)`,
      `CREATE TEMP TABLE intrusa (id int)`,
      `CREATE SCHEMA intruso`,
      `CREATE FUNCTION public.intrusa() RETURNS int LANGUAGE sql AS 'SELECT 1'`,
      `SELECT * FROM drizzle.__drizzle_migrations`,
      `ALTER TABLE public.notas_prueba DISABLE ROW LEVEL SECURITY`,
      `ALTER TABLE public.tiendas NO FORCE ROW LEVEL SECURITY`,
      `SET ROLE regalos_migrador`,
    ];
    const esperado: Record<string, string> = {};
    const obtenido: Record<string, string | undefined> = {};
    for (const rol of ROLES_APP) {
      for (const s of sentencias) {
        esperado[`${rol} · ${s}`] = '42501';
        obtenido[`${rol} · ${s}`] = await comoApp(async (c) => {
          await c.query(`SET ROLE ${rol}`);
          return (await intentar(c, s)).codigo;
        });
      }
    }
    expect(obtenido).toEqual(esperado);
    expect(await estadoReal()).toEqual(ESTADO_SEMBRADO);
  });

  it('row_security = off no abre la tabla: la consulta que filtraría la RLS falla', async () => {
    const r = await comoApp(async (c) => {
      await c.query('SET row_security = off');
      await c.query('SET ROLE app_tienda');
      await c.query("SELECT set_config('app.tienda_id', $1, false)", [T1.id]);
      return intentar(c, 'SELECT id FROM public.notas_prueba');
    });
    expect(r).toEqual({ codigo: '42501' });
  });

  it('regalos_cola cruda: no lee tiendas, notas, la vista ni drizzle, y no entra a los roles app_*', async () => {
    const sentencias = [
      'SELECT * FROM public.tiendas',
      'SELECT * FROM public.notas_prueba',
      'SELECT * FROM publico.tiendas_activas',
      'SELECT * FROM drizzle.__drizzle_migrations',
      'CREATE TABLE public.intrusa (id int)',
      ...ROLES_APP.map((r) => `SET ROLE ${r}`),
      'SET ROLE regalos_app',
    ];
    const obtenido = await arnes.conCliente('cola', async (c) => {
      const lista: Record<string, string | undefined> = {};
      for (const s of sentencias) lista[s] = (await intentar(c, s)).codigo;
      return lista;
    });
    expect(obtenido).toEqual(Object.fromEntries(sentencias.map((s) => [s, '42501'])));
  });
});
