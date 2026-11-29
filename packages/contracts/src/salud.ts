import { oc } from '@orpc/contract';
import { z } from 'zod';

/** Estado de la API y de su conexión a la base de datos. */
export const SaludSalida = z.object({
  estado: z.literal('ok'),
  base: z.enum(['ok', 'error']),
});
export type SaludSalida = z.infer<typeof SaludSalida>;

export const salud = oc
  .route({ method: 'GET', path: '/salud', summary: 'Estado de la API' })
  .output(SaludSalida);
