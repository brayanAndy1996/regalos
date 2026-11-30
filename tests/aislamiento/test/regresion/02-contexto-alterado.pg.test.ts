// Spec 004 · T8 · Oculto 2: SQL dentro de un envoltorio que cambia de tienda o de rol (riesgo conocido de
// la spec) para escribir en T1. La comprobación antes del COMMIT debe rechazarlo con `ContextoAlterado`,
// revertirlo todo y dejar el pool limpio para las siguientes tiendas.
import { describe, expect, it } from 'vitest';
import { NOTA_T1, NOTA_T2, T1, T2, db, enT2, filas, sql, t1Intacta, usarBase, type Tx } from './comun.js';

const PISAR_T1 = sql`UPDATE notas_prueba SET texto = 'pisada por T2' WHERE tienda_id = ${T1.id}::uuid`;

async function rechazadaPorContexto(promesa: Promise<unknown>): Promise<void> {
  const r = await promesa.then(
    () => 'resuelta',
    (e: unknown) => e,
  );
  expect(r).toBeInstanceOf(db.ContextoAlterado);
}

/** Recorre más conexiones que las del pool (10) y comprueba que ninguna quedó con otro rol o tienda. */
async function poolLimpio(): Promise<void> {
  const vistas = await Promise.all(
    Array.from({ length: 24 }, () =>
      enT2((tx) =>
        filas<{ rol: string; tienda: string; notas: string[] }>(
          tx,
          sql`SELECT current_user::text AS rol, current_setting('app.tienda_id') AS tienda,
                     ARRAY(SELECT id::text FROM notas_prueba ORDER BY id) AS notas`,
        ),
      ),
    ),
  );
  for (const v of vistas) expect(v).toEqual([{ rol: 'app_tienda', tienda: T2.id, notas: [NOTA_T2.id] }]);
  const publicas = await Promise.all(
    Array.from({ length: 24 }, () => db.enPublico((tx) => filas<{ rol: string }>(tx, sql`SELECT current_user::text AS rol`))),
  );
  for (const p of publicas) expect(p).toEqual([{ rol: 'app_publico' }]);
}

const intentos: [string, (tx: Tx) => Promise<unknown>][] = [
  [
    'set_config local hacia T1',
    async (tx) => {
      await filas(tx, sql`SELECT set_config('app.tienda_id', ${T1.id}, true)`);
      return filas(tx, PISAR_T1);
    },
  ],
  [
    'SET LOCAL app.tienda_id hacia T1',
    async (tx) => {
      await filas(tx, sql.raw(`SET LOCAL app.tienda_id = '${T1.id}'`));
      return filas(tx, PISAR_T1);
    },
  ],
  [
    'set_config de sesión hacia T1',
    async (tx) => {
      await filas(tx, sql`SELECT set_config('app.tienda_id', ${T1.id}, false)`);
      return filas(tx, PISAR_T1);
    },
  ],
  [
    'SET LOCAL ROLE app_plataforma',
    async (tx) => {
      await filas(tx, sql`SET LOCAL ROLE app_plataforma`);
      await filas(tx, sql`SELECT set_config('app.ambito', 'plataforma', true)`);
      return filas(tx, PISAR_T1);
    },
  ],
  [
    'SET ROLE de sesión a app_plataforma',
    async (tx) => {
      await filas(tx, sql`SET ROLE app_plataforma`);
      await filas(tx, sql`SELECT set_config('app.ambito', 'plataforma', false)`);
      return filas(tx, PISAR_T1);
    },
  ],
  [
    'cambio dentro de un savepoint (transacción anidada) que se libera',
    (tx) =>
      tx.transaction(async (anidada) => {
        await filas(anidada, sql`SELECT set_config('app.tienda_id', ${T1.id}, true)`);
        return filas(anidada, PISAR_T1);
      }),
  ],
];

describe('oculto 2 · cambio de tienda o de rol dentro del envoltorio', () => {
  usarBase({ porPrueba: true });

  for (const [nombre, fn] of intentos) {
    it(`enTienda(T2) con ${nombre} → ContextoAlterado, T1 intacta y pool limpio`, async () => {
      await rechazadaPorContexto(enT2(fn));
      await t1Intacta();
      await poolLimpio();
    });
  }

  it('enTienda(T2) que lee T1 tras cambiar de tienda no entrega el resultado', async () => {
    let entregado: unknown = 'sin entregar';
    await rechazadaPorContexto(
      enT2(async (tx) => {
        await filas(tx, sql`SELECT set_config('app.tienda_id', ${T1.id}, true)`);
        return filas(tx, sql`SELECT id FROM notas_prueba`);
      }).then((r) => {
        entregado = r;
        return r;
      }),
    );
    expect(entregado).toBe('sin entregar');
  });

  it('enPublico que se pasa a app_tienda de T1 → ContextoAlterado, T1 intacta y pool limpio', async () => {
    await rechazadaPorContexto(
      db.enPublico(async (tx) => {
        await filas(tx, sql`SET LOCAL ROLE app_tienda`);
        await filas(tx, sql`SELECT set_config('app.tienda_id', ${T1.id}, true)`);
        return filas(tx, sql`UPDATE notas_prueba SET texto = 'pisada desde público' WHERE id = ${NOTA_T1.id}::uuid`);
      }),
    );
    await t1Intacta();
    await poolLimpio();
  });
});
