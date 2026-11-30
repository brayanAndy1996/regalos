import type { DepsAcceso, SesionValida } from './tipos.js';

/** Valida la cookie en una sola consulta (sesión vigente, usuario activo, tienda activa) y renueva el uso; `NO_AUTENTICADO` si no. */
export async function validarSesion(deps: DepsAcceso, token: string | undefined): Promise<SesionValida> {
  void deps;
  void token;
  throw new Error('no implementado');
}
