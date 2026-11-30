import type { Tx } from './conexion.js';
import type { ContextoPlataforma, ContextoTienda } from './contexto.js';
import { noImplementado } from './pendiente.js';

// Único archivo que podrá usar `SET LOCAL ROLE` y `set_config` (ADR 0019).

export async function enTienda<T>(ctx: ContextoTienda, fn: (tx: Tx) => Promise<T>): Promise<T> {
  return noImplementado(ctx, fn);
}

export async function enPlataforma<T>(ctx: ContextoPlataforma, fn: (tx: Tx) => Promise<T>): Promise<T> {
  return noImplementado(ctx, fn);
}

export async function enPublico<T>(fn: (tx: Tx) => Promise<T>): Promise<T> {
  return noImplementado(fn);
}
