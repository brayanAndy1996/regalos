import type { z } from 'zod';
import type { Logger } from './log/logger.js';

/** Config inválida: lleva solo nombres de variables, nunca valores ni el error de zod. */
export class ErrorConfig extends Error {
  readonly variables: string[];

  constructor(variables: string[]) {
    const nombres = [...new Set(variables)].sort();
    super(`config.invalida: ${nombres.join(', ')}`);
    this.name = 'ErrorConfig';
    this.variables = nombres;
  }
}

export interface ProcesoSalida {
  exit(codigo: number): never;
}

export function cargarConfig<C>(
  esquema: z.ZodType<C, unknown>,
  fuente: Record<string, string | undefined> = process.env,
): Readonly<C> {
  const resultado = esquema.safeParse(fuente);
  if (!resultado.success) {
    const variables = resultado.error.issues
      .map((problema) => problema.path[0])
      .filter((nombre): nombre is string => typeof nombre === 'string');
    throw new ErrorConfig(variables);
  }
  return Object.freeze(resultado.data);
}

export function cargarConfigOSalir<C>(
  esquema: z.ZodType<C, unknown>,
  log: Logger,
  proceso: ProcesoSalida = process,
): Readonly<C> {
  try {
    return cargarConfig(esquema);
  } catch (e) {
    if (!(e instanceof ErrorConfig)) throw e;
    log.error('config.invalida', { variables: e.variables });
    return proceso.exit(1);
  }
}
