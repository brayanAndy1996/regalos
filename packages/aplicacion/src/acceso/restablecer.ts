import type { DepsAcceso } from './tipos.js';

/** Usa un enlace de un solo uso: fija la contraseña, cierra todas las sesiones y reinicia el conteo; `ENLACE_INVALIDO` si no vale. */
export async function restablecer(
  deps: DepsAcceso,
  entrada: { readonly token: string; readonly nueva: string },
): Promise<void> {
  void deps;
  void entrada;
  throw new Error('no implementado');
}
