import { noImplementado } from './pendiente.js';

/** Marca nominal: impide construir el tipo con un literal `{ tiendaId }`. */
declare const marca: unique symbol;
export type Marca<M extends string> = { readonly [marca]: M };

export type ContextoTienda = { readonly tiendaId: string } & Marca<'tienda'>;
export type ContextoPlataforma = { readonly origen: string } & Marca<'plataforma'>;

/** Entrada inválida al construir un contexto. El mensaje no incluye el valor recibido. */
export class ErrorContexto extends Error {}
/** El rol o la tienda de la sesión cambiaron dentro de un envoltorio. */
export class ContextoAlterado extends Error {}
/** Se usó un `tx` después de que su envoltorio terminó. */
export class TransaccionTerminada extends Error {}

/** UUID canónico en minúsculas o `ErrorContexto`. */
export function crearContextoTienda(tiendaId: unknown): ContextoTienda {
  return noImplementado(tiendaId);
}

/** `/^[a-z][a-z-]{0,31}$/` o `ErrorContexto`. */
export function crearContextoPlataforma(origen: unknown): ContextoPlataforma {
  return noImplementado(origen);
}
