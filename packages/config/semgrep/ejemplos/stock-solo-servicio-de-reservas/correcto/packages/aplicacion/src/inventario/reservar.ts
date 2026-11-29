// Correcto: el servicio de reservas sí escribe en existencias.
export async function reservar(tx: any, existencias: unknown, n: number) {
  await tx.update(existencias).set({ reservado: n });
}
