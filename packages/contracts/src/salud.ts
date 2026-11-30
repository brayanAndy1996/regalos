import { z } from 'zod';
import { rutaPublica } from './meta.js';

/** Estado de la API y de su conexión a la base de datos. */
export const SaludSalida = z.object({
  estado: z.literal('ok'),
  base: z.enum(['ok', 'error']),
});
export type SaludSalida = z.infer<typeof SaludSalida>;

export const salud = rutaPublica()
  .route({ method: 'GET', path: '/salud', summary: 'Estado de la API' })
  .output(SaludSalida);
