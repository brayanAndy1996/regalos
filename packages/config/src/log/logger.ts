import { pino } from 'pino';
import { filtrarCampos, normalizarEvento } from './campos.js';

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

type Nivel = keyof Logger;

// Nivel mínimo debug en desarrollo (ENTORNO ausente = desarrollo) e info en el resto.
function nivelMinimo(): Nivel {
  const entorno = process.env.ENTORNO;
  return entorno === undefined || entorno === 'desarrollo' ? 'debug' : 'info';
}

function marcaDeHora(hora: (() => string) | undefined): () => string {
  if (hora) return () => `,"hora":${JSON.stringify(hora())}`;
  return () => pino.stdTimeFunctions.isoTime().replace('"time"', '"hora"');
}

export function crearLogger(opciones: OpcionesLogger): Logger {
  // Síncrono para no perder la última línea antes de `exit`.
  const destino = opciones.destino ?? pino.destination({ dest: 1, sync: true });
  const base = pino(
    {
      level: nivelMinimo(),
      base: { servicio: opciones.servicio },
      timestamp: marcaDeHora(opciones.hora),
      formatters: { level: (nivel) => ({ nivel }) },
    },
    destino,
  );

  const emitir =
    (nivel: Nivel) =>
    (evento: string, campos?: Record<string, unknown>): void => {
      // El logger nunca lanza (A-2): filtrarCampos no lanza y un fallo al escribir se ignora.
      try {
        const { permitidos, descartados } = filtrarCampos(campos);
        const linea: Record<string, unknown> = { evento: normalizarEvento(evento), ...permitidos };
        if (descartados > 0) linea.descartados = descartados;
        base[nivel](linea);
      } catch {
        // Sin salida posible: lanzar aquí dejaría que Node imprima la excepción cruda.
      }
    };

  return { debug: emitir('debug'), info: emitir('info'), warn: emitir('warn'), error: emitir('error') };
}
