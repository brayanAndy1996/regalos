import type { ContractRouterClient } from '@orpc/contract';
import type { JsonifiedClient } from '@orpc/openapi-client';
import { createORPCClient } from '@orpc/client';
import { OpenAPILink } from '@orpc/openapi-client/fetch';
import { acceso } from './acceso.js';
import { salud } from './salud.js';

export * from './acceso.js';
export * from './dinero.js';
export * from './errores.js';
export * from './errores-valor.js';
export * from './meta.js';
export * from './salud.js';
export * from './textos.js';
export * from './tiempo.js';

/**
 * Contrato único de la API. Se escribe antes que el código (ADR 0010):
 * la API lo implementa y las apps lo consumen con el cliente tipado.
 * Inventar un procedimiento que no está aquí no compila.
 */
export const contrato = {
  salud,
  acceso,
};

export type Contrato = typeof contrato;
export type ClienteApi = JsonifiedClient<ContractRouterClient<Contrato>>;

/**
 * Crea el cliente tipado de la API.
 * @param urlBase URL de la API terminada en el prefijo de rutas, por ejemplo `http://localhost:3000/api`.
 */
export function crearClienteApi(urlBase: string, opciones: { fetch?: typeof fetch } = {}): ClienteApi {
  const link = new OpenAPILink(contrato, {
    url: urlBase,
    ...(opciones.fetch ? { fetch: opciones.fetch } : {}),
  });
  return createORPCClient(link);
}
