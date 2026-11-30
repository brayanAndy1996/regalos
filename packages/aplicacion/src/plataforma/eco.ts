import { dbParaBoss, enPlataforma, type ContextoPlataforma } from '@regalos/db';

export const COLA_ECO = 'prueba.eco';

/** Lo mínimo que necesitamos de pg-boss (evita acoplar la capa de aplicación a su API completa). */
export interface EncoladorBoss {
  send(name: string, data?: object | null, options?: { db?: unknown }): Promise<string | null>;
}

/**
 * Caso de uso de prueba (CA-3): encola `prueba.eco` DENTRO de `enPlataforma`,
 * usando la conexión de la transacción. Si la transacción revierte, el trabajo no existe.
 * @param fallar si es true, lanza tras encolar para probar el rollback.
 */
export async function encolarEco(
  ctx: ContextoPlataforma,
  boss: EncoladorBoss,
  entrada: { mensaje: string; fallar?: boolean },
): Promise<{ trabajoId: string | null }> {
  return enPlataforma(ctx, async (tx) => {
    const trabajoId = await boss.send(COLA_ECO, { mensaje: entrada.mensaje }, { db: dbParaBoss(tx) });
    if (entrada.fallar) throw new Error('rollback solicitado');
    return { trabajoId };
  });
}
