// Correcto: el único archivo que fija el rol y la tienda de la sesión.
export async function fijar(cliente: any, tiendaId: string) {
  await cliente.query('SET LOCAL ROLE app_tienda');
  await cliente.query("SELECT set_config('app.tienda_id', $1, true)", [tiendaId]);
}
