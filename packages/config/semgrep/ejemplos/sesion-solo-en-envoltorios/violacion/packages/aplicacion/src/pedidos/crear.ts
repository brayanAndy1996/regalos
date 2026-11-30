// VIOLA sesion-solo-en-envoltorios: un caso de uso sube a plataforma dentro de una transacción de tienda.
export async function crear(tx: any) {
  await tx.execute('SET LOCAL ROLE app_plataforma');
}
