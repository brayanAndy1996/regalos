import { esContexto } from './campos.js';
import type { Logger } from './logger.js';

export interface LoggerNest {
  log(mensaje: unknown, ...opcionales: unknown[]): void;
  error(mensaje: unknown, ...opcionales: unknown[]): void;
  warn(mensaje: unknown, ...opcionales: unknown[]): void;
  debug?(mensaje: unknown, ...opcionales: unknown[]): void;
  verbose?(mensaje: unknown, ...opcionales: unknown[]): void;
  fatal?(mensaje: unknown, ...opcionales: unknown[]): void;
}

type MetodoNest = 'log' | 'error' | 'warn' | 'debug' | 'verbose' | 'fatal';

const NIVELES: Record<MetodoNest, keyof Logger> = {
  log: 'info',
  error: 'error',
  warn: 'warn',
  debug: 'debug',
  verbose: 'debug',
  fatal: 'error',
};

// `instanceof` sobre un Proxy hostil lanza; el adaptador nunca lanza (A-2).
function esError(p: unknown): boolean {
  try {
    return p instanceof Error;
  } catch {
    return false;
  }
}

// Compatible por estructura con LoggerService de Nest; el mensaje se descarta siempre.
export function crearLoggerNest(log: Logger): LoggerNest {
  const emitir =
    (metodo: MetodoNest) =>
    (mensaje: unknown, ...opcionales: unknown[]): void => {
      const campos: Record<string, unknown> = {};
      // Nest pone el contexto siempre al final: solo se valida el último parámetro, nunca uno anterior (B-4).
      const ultimo = opcionales.length > 0 ? opcionales[opcionales.length - 1] : undefined;
      if (esContexto(ultimo)) campos.contexto = ultimo;
      const error = [mensaje, ...opcionales].find(esError);
      if (error !== undefined) campos.error = error;
      log[NIVELES[metodo]](`nest.${metodo}`, campos);
    };

  return {
    log: emitir('log'),
    error: emitir('error'),
    warn: emitir('warn'),
    debug: emitir('debug'),
    verbose: emitir('verbose'),
    fatal: emitir('fatal'),
  };
}
