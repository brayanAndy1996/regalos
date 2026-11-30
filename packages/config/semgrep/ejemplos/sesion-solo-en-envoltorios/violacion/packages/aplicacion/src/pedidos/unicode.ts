// Violación: identificador Unicode de Postgres que escribe `set_config` sin escribirlo (spec 004, B-4).
import { sql } from 'drizzle-orm';
import type { Tx } from './tipos.js';

export async function unicode(tx: Tx): Promise<void> {
  await tx.execute(sql`SELECT U&"set\\005fconfig"('app.tienda_id', '0192f0a0-0000-7000-8000-000000000001', true)`);
}
