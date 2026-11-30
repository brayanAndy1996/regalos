// Correcto: el envoltorio abre y cierra la transacción; un error dentro revierte todo. `CASE … END`, `'flex-end'`,
// el evento `'abort'` y un mensaje que dice «rollback» no son control de transacción.
import { enTienda, type ContextoTienda } from '@regalos/db';
import { sql } from 'drizzle-orm';

export const alineacion = { justifyContent: 'flex-end' };

export async function crearPedido(ctx: ContextoTienda, senal: AbortSignal): Promise<void> {
  senal.addEventListener('abort', () => undefined);
  await enTienda(ctx, async (tx) => {
    await tx.execute(sql`SELECT CASE WHEN true THEN 1 ELSE 0 END AS uno`);
    await tx.execute(sql`SELECT 1 WHERE CASE WHEN ${1} = 1 THEN true ELSE ${false} END AND true`);
    throw new Error('rollback solicitado');
  });
}
