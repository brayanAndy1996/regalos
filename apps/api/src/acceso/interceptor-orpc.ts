import { ORPCError } from '@orpc/client';
import { Logger } from '@nestjs/common';
import { MENSAJE_ENTRADA, MENSAJE_INTERNO } from './filtro-errores.js';

/**
 * Interceptor de los procedimientos de oRPC (`ORPCModule.forRoot({ interceptors })`): un 400 de validación sale sin
 * `data` (los `issues` pueden traer claves o valores de la entrada; CA-19) y un error inesperado se registra sin su
 * mensaje y sale con un texto fijo en español.
 */
export function interceptorDeErrores() {
  const log = new Logger('ExceptionsHandler');
  return async ({ next }: { next: () => Promise<unknown> }): Promise<unknown> => {
    try {
      return await next();
    } catch (error) {
      if (error instanceof ORPCError) {
        if (error.code === 'BAD_REQUEST' && !error.defined) {
          throw new ORPCError('BAD_REQUEST', { status: 400, message: MENSAJE_ENTRADA });
        }
        if (error.code === 'INTERNAL_SERVER_ERROR' && !error.defined) {
          log.error(error.cause ?? error);
          throw new ORPCError('INTERNAL_SERVER_ERROR', { status: 500, message: MENSAJE_INTERNO });
        }
        throw error;
      }
      log.error(error);
      throw new ORPCError('INTERNAL_SERVER_ERROR', { status: 500, message: MENSAJE_INTERNO });
    }
  };
}
