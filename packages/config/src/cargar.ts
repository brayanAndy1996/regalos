import type { z } from 'zod';
import type { Logger } from './log/logger.js';
import { noImplementado } from './entorno.js';

export class ErrorConfig extends Error {
  readonly variables: string[];

  constructor(_variables: string[]) {
    super('no implementado');
    this.variables = [];
    noImplementado(_variables);
  }
}

export interface ProcesoSalida {
  exit(codigo: number): never;
}

export function cargarConfig<C>(
  _esquema: z.ZodType<C, unknown>,
  _fuente: Record<string, string | undefined> = process.env,
): Readonly<C> {
  return noImplementado(_esquema, _fuente);
}

export function cargarConfigOSalir<C>(
  _esquema: z.ZodType<C, unknown>,
  _log: Logger,
  _proceso: ProcesoSalida = process,
): Readonly<C> {
  return noImplementado(_esquema, _log, _proceso);
}
