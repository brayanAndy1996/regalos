import type { Tx } from './conexion.js';

/**
 * Adapta una transacción de Drizzle a la interfaz `IDatabase` de pg-boss,
 * para que `boss.send(..., { db })` use la MISMA conexión/transacción (ADR 0012).
 */
export function dbParaBoss(tx: Tx) {
  const cliente = (tx as unknown as { session: { client: { query: (t: string, v?: unknown[]) => Promise<{ rows: unknown[] }> } } })
    .session.client;
  return {
    async executeSql(texto: string, valores?: unknown[]) {
      const r = await cliente.query(texto, valores);
      return { rows: r.rows as any[] };
    },
  };
}
