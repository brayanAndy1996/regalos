// VIOLA sql-sin-texto-armado: consulta concatenada con un valor de afuera.
export async function limpiar(cliente: any, tabla: string) {
  await cliente.query('DELETE FROM ' + tabla);
}
