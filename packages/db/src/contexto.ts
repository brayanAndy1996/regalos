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

/** Contexto del acceso (ADR 0020): global (ingreso, validación, administrador) o de una tienda (dueño sobre su vendedor). */
export type ContextoAcceso = (
  | { readonly alcance: 'global' }
  | { readonly alcance: 'tienda'; readonly tiendaId: string }
) &
  Marca<'acceso'>;

const deAcceso = new WeakSet<object>();

/** Contexto de alcance global. Solo en `packages/aplicacion/src/acceso` y `packages/db`. */
export function crearContextoAccesoGlobal(): ContextoAcceso {
  const ctx = Object.freeze({ alcance: 'global' as const });
  deAcceso.add(ctx);
  return ctx as ContextoAcceso;
}

/** Contexto de alcance de tienda; la tienda sale de un `ContextoTienda` ya construido por el guard, o `ErrorContexto`. */
export function contextoAccesoDeTienda(ctx: ContextoTienda): ContextoAcceso {
  const tiendaId = tiendaDe(ctx);
  const acceso = Object.freeze({ alcance: 'tienda' as const, tiendaId });
  deAcceso.add(acceso);
  return acceso as ContextoAcceso;
}

/** Alcance y tienda (`null` en el global) de un contexto construido aquí, o `ErrorContexto`. Interno del paquete. */
export function alcanceDe(ctx: ContextoAcceso): { alcance: 'global' | 'tienda'; tiendaId: string | null } {
  if (typeof ctx !== 'object' || ctx === null || !deAcceso.has(ctx)) throw new ErrorContexto('contexto de acceso inválido');
  return ctx.alcance === 'global' ? { alcance: 'global', tiendaId: null } : { alcance: 'tienda', tiendaId: ctx.tiendaId };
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
