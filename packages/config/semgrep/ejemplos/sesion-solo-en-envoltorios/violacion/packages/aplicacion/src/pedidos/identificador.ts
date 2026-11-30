// Violación: `set_config` como identificador de Drizzle (spec 004, B-4).
import { sql } from 'drizzle-orm';
import type { Tx } from './tipos.js';

export async function identificador(tx: Tx): Promise<void> {
  await tx.execute(sql`SELECT ${sql.identifier('set_config')}('app.tienda_id', ${'0192f0a0-0000-7000-8000-000000000001'}, true)`);
}
