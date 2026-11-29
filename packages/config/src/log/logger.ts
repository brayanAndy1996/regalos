import { noImplementado } from '../entorno.js';

export type ServicioLog = 'api' | 'worker' | 'migraciones';

export interface DestinoLog {
  write(linea: string): void;
}

export interface OpcionesLogger {
  servicio: ServicioLog;
  destino?: DestinoLog;
  hora?: () => string;
}

export interface Logger {
  debug(evento: string, campos?: Record<string, unknown>): void;
  info(evento: string, campos?: Record<string, unknown>): void;
  warn(evento: string, campos?: Record<string, unknown>): void;
  error(evento: string, campos?: Record<string, unknown>): void;
}

export function crearLogger(_opciones: OpcionesLogger): Logger {
  return noImplementado(_opciones);
}
