import { Catch, HttpException, Logger, type ArgumentsHost, type ExceptionFilter } from '@nestjs/common';
import { ORPCError } from '@orpc/client';
import { errorConNombre } from '@regalos/contracts';
import type { Response } from 'express';

/** Cuerpo de un error de la API: `{ code, message }` más el estado (el mismo que genera oRPC); nunca `data` ni la entrada. */
export interface CuerpoDeError {
  readonly defined: boolean;
  readonly code: string;
  readonly status: number;
  readonly message: string;
}

const MENSAJE_ENTRADA = 'Los datos enviados no son válidos.';
const MENSAJE_INTERNO = 'Ocurrió un error. Vuelve a intentarlo.';

function cuerpoDe(code: string, status: number, message: string, defined = false): CuerpoDeError {
  return { defined, code, status, message };
}

/** Estado y tipo de un error de `body-parser`/`http-errors` (JSON roto, cuerpo enorme…), sin leer su mensaje. */
function errorDeLecturaDelCuerpo(exception: unknown): number | undefined {
  if (typeof exception !== 'object' || exception === null) return undefined;
  const { type, status, statusCode } = exception as { type?: unknown; status?: unknown; statusCode?: unknown };
  const prefijos = ['entity.', 'encoding.', 'charset.'];
  if (typeof type !== 'string' || !prefijos.some((p) => type.startsWith(p))) return undefined;
  const estado = typeof status === 'number' ? status : statusCode;
  return typeof estado === 'number' && estado >= 400 && estado < 500 ? estado : 400;
}

/**
 * Convierte cualquier error en `{ code, message }` con mensaje fijo: nunca repite la entrada (un JSON roto de
 * `body-parser` trae un trozo del cuerpo en su mensaje; CA-19) y no deja salir nada de un error inesperado.
 */
export function aCuerpoDeError(exception: unknown): CuerpoDeError | undefined {
  if (exception instanceof ORPCError) {
    const sinEco = exception.code === 'BAD_REQUEST' && !exception.defined;
    return cuerpoDe(exception.code, exception.status, sinEco ? MENSAJE_ENTRADA : exception.message, exception.defined);
  }
  const estadoDelCuerpo = errorDeLecturaDelCuerpo(exception);
  if (estadoDelCuerpo !== undefined) {
    return cuerpoDe(estadoDelCuerpo === 413 ? 'PAYLOAD_TOO_LARGE' : 'BAD_REQUEST', estadoDelCuerpo, MENSAJE_ENTRADA);
  }
  if (exception instanceof HttpException) {
    if (exception.getStatus() === 404) {
      const { code, status, message } = errorConNombre('NO_ENCONTRADO');
      return cuerpoDe(code, status, message, true);
    }
    return cuerpoDe('BAD_REQUEST', exception.getStatus(), MENSAJE_ENTRADA);
  }
  return undefined;
}

/** Filtro global: el único lugar que decide cómo sale un error que no pasó por un procedimiento de oRPC. */
@Catch()
export class FiltroDeErrores implements ExceptionFilter {
  /** Mismo contexto que el filtro por defecto de Nest: el log sale como `nest.error` con `contexto: ExceptionsHandler`. */
  private readonly log = new Logger('ExceptionsHandler');

  catch(exception: unknown, host: ArgumentsHost): void {
    const res = host.switchToHttp().getResponse<Response>();
    let cuerpo = aCuerpoDeError(exception);
    if (cuerpo === undefined) {
      this.log.error(exception);
      cuerpo = cuerpoDe('INTERNAL_SERVER_ERROR', 500, MENSAJE_INTERNO);
    }
    if (res.headersSent) return;
    res.status(cuerpo.status).json(cuerpo);
  }
}

export { MENSAJE_ENTRADA, MENSAJE_INTERNO };
