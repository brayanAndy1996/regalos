import type { Rol } from '@regalos/contracts';

/** Vigencia de una sesión según el rol (PA-2), en milisegundos. */
export interface PoliticaSesion {
  readonly inactividadMs: number;
  readonly duracionMaximaMs: number;
}

const HORA_MS = 3_600_000;
const DIA_MS = 24 * HORA_MS;
const DURACION_MAXIMA_MS = 90 * DIA_MS;

/** 30 días sin uso (dueño, vendedor, repartidor) o 12 h (administrador, operador); 90 días desde el ingreso para todos. */
export function politicaDeSesion(rol: Rol): PoliticaSesion {
  const deOficina = rol === 'administrador' || rol === 'operador';
  return { inactividadMs: deOficina ? 12 * HORA_MS : 30 * DIA_MS, duracionMaximaMs: DURACION_MAXIMA_MS };
}
