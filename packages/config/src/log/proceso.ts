import type { Logger } from './logger.js';

export interface ProcesoEventos {
  on(evento: 'unhandledRejection' | 'uncaughtException', escuchador: (razon: unknown) => void): unknown;
  exit(codigo: number): never;
}

// Registra solo tipo y codigo del error (serializarError) y sale con 1 (CA-9).
export function instalarManejadoresProceso(log: Logger, proceso: ProcesoEventos = process): void {
  const manejar = (razon: unknown): void => {
    log.error('proceso.error_no_controlado', { error: razon });
    proceso.exit(1);
  };
  proceso.on('unhandledRejection', manejar);
  proceso.on('uncaughtException', manejar);
}
