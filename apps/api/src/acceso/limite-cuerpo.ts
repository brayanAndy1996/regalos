import type { NextFunction, Request, Response } from 'express';
import type { CuerpoDeError } from './filtro-errores.js';

/** Tamaño máximo del cuerpo de una petición (H-44): 100 KB, suficiente para cualquier ruta del contrato `acceso`. */
export const LIMITE_CUERPO_BYTES = 100 * 1024;

const METODOS_SIN_CUERPO: ReadonlySet<string> = new Set(['GET', 'HEAD', 'OPTIONS']);
const MENSAJE_TIPO = 'El tipo de contenido no es válido.';
const MENSAJE_TAMANO = 'Los datos enviados son demasiado grandes.';

/** `true` si la petición declara un cuerpo: `Content-Length` mayor que 0 o `Transfer-Encoding`. */
function declaraCuerpo(req: Request): boolean {
  const largo = req.headers['content-length'];
  if (largo !== undefined) return largo.trim() !== '0';
  return req.headers['transfer-encoding'] !== undefined;
}

function esJson(tipo: string | undefined): boolean {
  const principal = (tipo ?? '').split(';')[0]?.trim().toLowerCase() ?? '';
  return principal === 'application/json';
}

function rechazar(res: Response, status: number, code: string, message: string): void {
  const cuerpo: CuerpoDeError = { defined: false, code, status, message };
  res.status(status).json(cuerpo);
}

/**
 * Middleware que corre antes de cualquier lector de cuerpo (H-44): una petición con cuerpo solo se acepta como
 * `application/json` (415) y con `Content-Length` hasta el límite (413). Sin `Content-Length` (chunked, gzip), el
 * parser JSON de Nest aplica el mismo límite sobre lo ya descomprimido. Nunca lee ni repite el cuerpo.
 */
export function limiteDeCuerpo(req: Request, res: Response, next: NextFunction): void {
  if (METODOS_SIN_CUERPO.has(req.method.toUpperCase()) || !declaraCuerpo(req)) {
    next();
    return;
  }
  if (!esJson(req.headers['content-type'])) {
    rechazar(res, 415, 'UNSUPPORTED_MEDIA_TYPE', MENSAJE_TIPO);
    return;
  }
  if (Number(req.headers['content-length']) > LIMITE_CUERPO_BYTES) {
    rechazar(res, 413, 'PAYLOAD_TOO_LARGE', MENSAJE_TAMANO);
    return;
  }
  next();
}
