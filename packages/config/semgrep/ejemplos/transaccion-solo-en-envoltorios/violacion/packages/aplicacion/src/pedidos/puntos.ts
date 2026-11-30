// Violación: puntos de guardado y fin de transacción escritos a mano (spec 004, B-3).
import { enTienda, type ContextoTienda } from '@regalos/db';
import { sql } from 'drizzle-orm';

export async function puntos(ctx: ContextoTienda): Promise<void> {
  await enTienda(ctx, async (tx) => {
    await tx.execute(sql`SAVEPOINT antes`);
    await tx.execute(sql`ROLLBACK TO SAVEPOINT antes`);
    await tx.execute(sql`RELEASE antes`);
  });
}
