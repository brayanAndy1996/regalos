import type { Logger } from './logger.js';

export interface ProcesoEventos {
  on(evento: 'unhandledRejection' | 'uncaughtException', escuchador: (razon: unknown) => void): unknown;
  exit(codigo: number): never;
}

// Registra solo tipo y codigo del error (serializarError) y sale con 1 (CA-9).
export function instalarManejadoresProceso(log: Logger, proceso: ProcesoEventos = process): void {
  // Siempre termina con exit(1), aunque registrar falle (A-2).
  const manejar = (razon: unknown): void => {
    try {
      log.error('proceso.error_no_controlado', { error: razon });
    } catch {
      // Se sale igual: lo importante es no dejar a Node imprimir la razón cruda.
    }
    proceso.exit(1);
  };
  proceso.on('unhandledRejection', manejar);
  proceso.on('uncaughtException', manejar);
}
