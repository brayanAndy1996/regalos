import type { ActorAcceso, DepsAcceso } from './tipos.js';

/** Cierra la sesión actual. */
export async function salir(deps: DepsAcceso, actor: ActorAcceso): Promise<void> {
  void deps;
  void actor;
  throw new Error('no implementado');
}

/** Cierra todas las sesiones del usuario menos la actual. */
export async function cerrarOtrasSesiones(deps: DepsAcceso, actor: ActorAcceso): Promise<void> {
  void deps;
  void actor;
  throw new Error('no implementado');
}

/** Cambia la contraseña (exige la actual; cuenta como intento) y cierra las demás sesiones. */
export async function cambiarContrasena(
  deps: DepsAcceso,
  actor: ActorAcceso,
  entrada: { readonly actual: string; readonly nueva: string },
): Promise<void> {
  void deps;
  void actor;
  void entrada;
  throw new Error('no implementado');
}
