import type { Request } from 'express';
import type { ActorAcceso, DepsAcceso } from '@regalos/aplicacion';

/** Token de inyección de las dependencias de los casos de uso del acceso. */
export const DEPS_ACCESO = Symbol('DEPS_ACCESO');

/** Petición con el actor que el guard validó (solo las rutas con sesión lo llevan). */
export interface PeticionConActor extends Request {
  actorAcceso?: ActorAcceso;
}

export type { ActorAcceso, DepsAcceso };
