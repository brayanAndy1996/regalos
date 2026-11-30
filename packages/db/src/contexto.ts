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

const LARGO_UUID = 36;
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;
const LARGO_MAXIMO_ORIGEN = 32;
const ORIGEN = /^[a-z][a-z-]{0,31}$/;

// Solo los contextos construidos aquí valen en los envoltorios: un objeto forjado (sin pasar por el
// constructor, p. ej. con `as`) se rechaza en tiempo de ejecución, no solo en los tipos.
const deTienda = new WeakSet<object>();
const dePlataforma = new WeakSet<object>();

/** `true` solo para un texto (nunca se convierte la entrada: sin `String(x)`, `toString` ni getters). */
function esTextoValido(x: unknown, largoMaximo: number, forma: RegExp): x is string {
  return typeof x === 'string' && x.length <= largoMaximo && forma.test(x);
}

/** UUID canónico en minúsculas o `ErrorContexto`. */
export function crearContextoTienda(tiendaId: unknown): ContextoTienda {
  if (!esTextoValido(tiendaId, LARGO_UUID, UUID)) throw new ErrorContexto('contexto de tienda inválido');
  const ctx = Object.freeze({ tiendaId });
  deTienda.add(ctx);
  return ctx as ContextoTienda;
}

/** `/^[a-z][a-z-]{0,31}$/` o `ErrorContexto`. */
export function crearContextoPlataforma(origen: unknown): ContextoPlataforma {
  if (!esTextoValido(origen, LARGO_MAXIMO_ORIGEN, ORIGEN)) throw new ErrorContexto('contexto de plataforma inválido');
  const ctx = Object.freeze({ origen });
  dePlataforma.add(ctx);
  return ctx as ContextoPlataforma;
}

/** Tienda de un contexto construido con `crearContextoTienda`, o `ErrorContexto`. Interno del paquete. */
export function tiendaDe(ctx: ContextoTienda): string {
  if (typeof ctx !== 'object' || ctx === null || !deTienda.has(ctx)) throw new ErrorContexto('contexto de tienda inválido');
  return ctx.tiendaId;
}

/** Comprueba que el contexto se construyó con `crearContextoPlataforma`, o `ErrorContexto`. Interno del paquete. */
export function comprobarPlataforma(ctx: ContextoPlataforma): void {
  if (typeof ctx !== 'object' || ctx === null || !dePlataforma.has(ctx)) {
    throw new ErrorContexto('contexto de plataforma inválido');
  }
}
