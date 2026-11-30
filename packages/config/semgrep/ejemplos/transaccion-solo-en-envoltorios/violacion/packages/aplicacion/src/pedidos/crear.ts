// Violación: confirma la transacción del envoltorio desde `fn`; lo escrito queda aunque después falle (spec 004, B-3).
import { enTienda, type ContextoTienda } from '@regalos/db';
import { sql } from 'drizzle-orm';

export async function crearPedido(ctx: ContextoTienda): Promise<void> {
  await enTienda(ctx, async (tx) => {
    await tx.execute(sql`INSERT INTO notas (texto) VALUES ('Florería Ficticia'); COMMIT`);
  });
}
