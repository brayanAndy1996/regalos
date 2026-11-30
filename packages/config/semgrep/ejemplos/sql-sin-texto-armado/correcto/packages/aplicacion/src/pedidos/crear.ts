// Correcto: la plantilla `sql` de Drizzle parametriza cada valor; `sql.raw` solo con un literal fijo.
import { sql } from 'drizzle-orm';

export async function crear(tx: any, id: string) {
  await tx.execute(sql`SELECT id FROM notas_prueba WHERE id = ${id}`);
  await tx.execute(sql.raw('SELECT 1'));
}
