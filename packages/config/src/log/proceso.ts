import { noImplementado } from '../entorno.js';
import type { Logger } from './logger.js';

export interface ProcesoEventos {
  on(evento: 'unhandledRejection' | 'uncaughtException', escuchador: (razon: unknown) => void): unknown;
  exit(codigo: number): never;
}

export function instalarManejadoresProceso(_log: Logger, _proceso: ProcesoEventos = process): void {
  noImplementado(_log, _proceso);
}
