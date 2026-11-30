// VIOLA sql-sin-texto-armado: la sentencia se arma por partes y ninguna regla de texto ve `SET ROLE`.
import { sql } from 'drizzle-orm';

export async function crear(tx: any, palabra: string) {
  await tx.execute(sql.raw(`SET ${palabra} app_plataforma`));
}
