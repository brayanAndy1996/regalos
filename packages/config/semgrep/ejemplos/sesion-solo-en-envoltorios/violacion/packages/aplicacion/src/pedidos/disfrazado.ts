// VIOLA sesion-solo-en-envoltorios: comentario entre palabras y nombres entre comillas (Postgres los acepta).
export async function disfrazado(cliente: any, id: string) {
  await cliente.query('SET/**/ROLE app_plataforma');
  await cliente.query('SELECT "set_config"(\'app.tienda_id\', $1, true)', [id]);
  await cliente.query('SET "app"."tienda_id" = DEFAULT');
}
