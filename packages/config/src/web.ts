import { z } from 'zod';
import type { Entorno } from './entorno.js';
import { noImplementado } from './entorno.js';

export { ErrorConfig } from './cargar.js';

export interface ConfigWeb {
  entorno: Entorno;
  apiUrlInterna: string;
}

export const esquemaWeb: z.ZodType<ConfigWeb, unknown> = z.custom<ConfigWeb>(() => noImplementado());

export function cargarConfigWeb(
  _fuente: Record<string, string | undefined> = process.env,
): Readonly<ConfigWeb> {
  return noImplementado(_fuente);
}

export interface ProcesoWeb {
  exit(codigo: number): never;
}

export function validarConfigWebAlArrancar(
  _servicio: 'panel' | 'marketplace',
  _proceso: ProcesoWeb = process,
): void {
  noImplementado(_servicio, _proceso);
}
