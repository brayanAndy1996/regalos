// VIOLA stock-solo-servicio-de-reservas: un servicio de pedidos escribe stock directamente.
export async function confirmar(tx: any, existencias: unknown, n: number) {
  await tx.update(existencias).set({ reservado: n });
}
