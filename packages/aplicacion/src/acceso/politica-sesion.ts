import type { Rol } from '@regalos/contracts';

/** Vigencia de una sesión según el rol (PA-2), en milisegundos. */
export interface PoliticaSesion {
  readonly inactividadMs: number;
  readonly duracionMaximaMs: number;
}

/** 30 días sin uso (dueño, vendedor, repartidor) o 12 h (administrador, operador); 90 días desde el ingreso para todos. */
export function politicaDeSesion(rol: Rol): PoliticaSesion {
  void rol;
  throw new Error('no implementado');
}
