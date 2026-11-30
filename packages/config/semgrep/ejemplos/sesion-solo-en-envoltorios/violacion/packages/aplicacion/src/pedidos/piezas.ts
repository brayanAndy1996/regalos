// Violación: el SQL de sesión armado con piezas que la plantilla `sql` compone (spec 004, B-4).
import { sql } from 'drizzle-orm';
import type { Tx } from './tipos.js';

export async function piezas(tx: Tx): Promise<void> {
  await tx.execute(sql`SET ${sql.raw('ROLE')} app_plataforma`);
}
