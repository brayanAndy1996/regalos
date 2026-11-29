import { noImplementado } from '../entorno.js';
import type { Logger } from './logger.js';

export interface LoggerNest {
  log(mensaje: unknown, ...opcionales: unknown[]): void;
  error(mensaje: unknown, ...opcionales: unknown[]): void;
  warn(mensaje: unknown, ...opcionales: unknown[]): void;
  debug?(mensaje: unknown, ...opcionales: unknown[]): void;
  verbose?(mensaje: unknown, ...opcionales: unknown[]): void;
  fatal?(mensaje: unknown, ...opcionales: unknown[]): void;
}

export function crearLoggerNest(_log: Logger): LoggerNest {
  return noImplementado(_log);
}
