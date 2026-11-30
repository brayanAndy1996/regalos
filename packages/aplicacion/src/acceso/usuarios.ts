import type { Rol, Usuario } from '@regalos/contracts';
import type { ActorAcceso, DepsAcceso } from './tipos.js';

/** Lista los usuarios de la tienda del dueño o, para el administrador, todos (o los de `tiendaId`). */
export async function listarUsuarios(
  deps: DepsAcceso,
  actor: ActorAcceso,
  entrada: { readonly tiendaId?: string },
): Promise<readonly Usuario[]> {
  void deps;
  void actor;
  void entrada;
  throw new Error('no implementado');
}

/** Un usuario por id; de otra tienda o inexistente: `NO_ENCONTRADO` idéntico. */
export async function obtenerUsuario(deps: DepsAcceso, actor: ActorAcceso, id: string): Promise<Usuario> {
  void deps;
  void actor;
  void id;
  throw new Error('no implementado');
}

export interface EntradaCrearUsuario {
  readonly nombre: string;
  /** Ya normalizado a `+519XXXXXXXX` por el contrato. */
  readonly celular: string;
  readonly rol: Rol;
  readonly tiendaId?: string;
}

/** Crea el usuario sin contraseña y su enlace de activación (24 h). */
export async function crearUsuario(
  deps: DepsAcceso,
  actor: ActorAcceso,
  entrada: EntradaCrearUsuario,
): Promise<{ readonly usuario: Usuario; readonly enlace: string }> {
  void deps;
  void actor;
  void entrada;
  throw new Error('no implementado');
}

/** Suspende al usuario y borra sus sesiones en la misma transacción. */
export async function suspenderUsuario(deps: DepsAcceso, actor: ActorAcceso, id: string): Promise<Usuario> {
  void deps;
  void actor;
  void id;
  throw new Error('no implementado');
}

export async function reactivarUsuario(deps: DepsAcceso, actor: ActorAcceso, id: string): Promise<Usuario> {
  void deps;
  void actor;
  void id;
  throw new Error('no implementado');
}

/** Elimina al usuario: borra sesiones y enlaces, libera el cupo y lo deja invisible. */
export async function eliminarUsuario(deps: DepsAcceso, actor: ActorAcceso, id: string): Promise<Usuario> {
  void deps;
  void actor;
  void id;
  throw new Error('no implementado');
}

/** Enlace nuevo de restablecimiento; invalida los anteriores del usuario. */
export async function generarEnlace(
  deps: DepsAcceso,
  actor: ActorAcceso,
  id: string,
): Promise<{ readonly enlace: string }> {
  void deps;
  void actor;
  void id;
  throw new Error('no implementado');
}

/** Borra todas las sesiones del usuario. */
export async function cerrarSesionesDeUsuario(deps: DepsAcceso, actor: ActorAcceso, id: string): Promise<void> {
  void deps;
  void actor;
  void id;
  throw new Error('no implementado');
}
