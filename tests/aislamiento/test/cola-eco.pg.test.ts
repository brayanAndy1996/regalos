// Spec 004 · Hallazgo H-24 (A-4) · Con la RLS forzada en `pgboss.job_common` (cola/0003_rls_trabajos.sql), el caso de
// uso real `encolarEco` (enPlataforma + dbParaBoss) sigue encolando `prueba.eco`, y pg-boss como regalos_cola (el
// worker) lo toma y lo completa. Solo con las API públicas de @regalos/aplicacion y @regalos/db.
// Datos inventados (Ley 29733): mensajes de prueba sin datos personales.
import { COLA_ECO, encolarEco } from '@regalos/aplicacion';
import { crearContextoPlataforma } from '@regalos/db';
import { PgBoss } from 'pg-boss';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { conCliente, hayBase, limpiarBase, prepararBase, urlDe } from './apoyo.js';

const conBase = await hayBase();

interface Trabajo {
  id: string;
  data: Record<string, unknown> | null;
  state: string;
}

/** Ids de los trabajos que crea este archivo, para borrar solo esos al terminar. */
const creados: string[] = [];

function trabajoComoAdmin(id: string): Promise<Trabajo | undefined> {
  return conCliente('admin', async (c) => {
    const { rows } = await c.query<Trabajo>('SELECT id::text, data, state::text FROM pgboss.job WHERE id = $1::uuid', [id]);
    return rows[0];
  });
}

function trabajosConMensaje(mensaje: string): Promise<number> {
  return conCliente('admin', async (c) => {
    const { rows } = await c.query<{ n: number }>("SELECT count(*)::int AS n FROM pgboss.job WHERE name = $1 AND data ->> 'mensaje' = $2", [
      COLA_ECO,
      mensaje,
    ]);
    return rows[0]?.n ?? -1;
  });
}

describe.skipIf(!conBase)('H-24 · el eco con enPlataforma y la RLS forzada en job_common', () => {
  let boss: PgBoss | undefined;
  const jefe = (): PgBoss => {
    if (!boss) throw new Error('pg-boss no arrancó');
    return boss;
  };

  beforeAll(async () => {
    await prepararBase();
    // Como el worker: regalos_cola, sin instalar ni migrar el esquema (eso lo hace migrar.ts).
    boss = new PgBoss({ connectionString: urlDe('cola'), schedule: false, supervise: false, migrate: false, createSchema: false });
    boss.on('error', () => undefined);
    await boss.start();
    if (!(await boss.getQueue(COLA_ECO))) await boss.createQueue(COLA_ECO);
  });

  afterAll(async () => {
    if (creados.length > 0) {
      await conCliente('admin', (c) => c.query('DELETE FROM pgboss.job WHERE id = ANY($1::uuid[])', [creados])).catch(() => undefined);
    }
    await boss?.stop({ graceful: false }).catch(() => undefined);
    await limpiarBase();
  });

  it('encolarEco deja el trabajo con su data y nace created', async () => {
    const { trabajoId } = await encolarEco(crearContextoPlataforma('pruebas-eco'), jefe(), { mensaje: 'eco h24 uno' });
    expect(trabajoId).toEqual(expect.any(String));
    if (trabajoId) creados.push(trabajoId);
    expect(await trabajoComoAdmin(trabajoId ?? '')).toEqual({ id: trabajoId, data: { mensaje: 'eco h24 uno' }, state: 'created' });
  });

  it('encolarEco con fallar: el trabajo se revierte', async () => {
    await expect(encolarEco(crearContextoPlataforma('pruebas-eco'), jefe(), { mensaje: 'eco h24 revertido', fallar: true })).rejects.toThrow(
      'rollback solicitado',
    );
    expect(await trabajosConMensaje('eco h24 revertido')).toBe(0);
  });

  it('regalos_cola toma el eco y lo completa con la RLS forzada', async () => {
    const { trabajoId } = await encolarEco(crearContextoPlataforma('pruebas-eco'), jefe(), { mensaje: 'eco h24 dos' });
    if (!trabajoId) throw new Error('encolarEco no devolvió id');
    creados.push(trabajoId);

    const tomados = await jefe().fetch(COLA_ECO, { batchSize: 100 });
    expect(tomados.find((t) => t.id === trabajoId)?.data).toEqual({ mensaje: 'eco h24 dos' });

    await jefe().complete(COLA_ECO, trabajoId, { eco: 'eco h24 dos' });
    expect((await trabajoComoAdmin(trabajoId))?.state).toBe('completed');
  });
});
