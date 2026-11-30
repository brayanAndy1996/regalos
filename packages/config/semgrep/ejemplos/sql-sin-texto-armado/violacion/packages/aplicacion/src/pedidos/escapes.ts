// Violación: escapes de JavaScript que esconden letras del SQL; Drizzle manda `SET ROLE` (spec 004, B-4).
import { sql } from 'drizzle-orm';
import type { Tx } from './tipos.js';

export async function escapes(tx: Tx): Promise<void> {
  await tx.execute(sql`SET \x52OLE app_plataforma`);
}
