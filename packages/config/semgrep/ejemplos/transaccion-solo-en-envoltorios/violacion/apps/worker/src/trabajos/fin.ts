// Violación: `END` y `abort` son `COMMIT` y `ROLLBACK` con otro nombre (spec 004, B-3).
import { enPublico } from '@regalos/db';
import { sql } from 'drizzle-orm';

export async function fin(): Promise<void> {
  await enPublico(async (tx) => {
    await tx.execute(sql`SELECT 1; END`);
    await tx.execute('abort');
  });
}
