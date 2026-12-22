import { z } from 'zod';
import { erroresValor } from './errores-valor.js';

/** El día existe en el calendario y su año va de 1900 a 9999. Recibe un texto que ya tiene la forma `AAAA-MM-DD`. */
function esDiaDeCalendario(texto: string): boolean {
  void texto;
  throw new Error('no implementado');
}

/** Día de calendario en Lima, `AAAA-MM-DD`, de 1900 a 9999. No es un instante: no tiene hora ni zona. */
export const FechaLima = z
  .string({ error: erroresValor.FECHA_INVALIDA })
  .regex(/^\d{4}-\d{2}-\d{2}$/, { error: erroresValor.FECHA_INVALIDA, abort: true })
  .refine(esDiaDeCalendario, { error: erroresValor.FECHA_INVALIDA })
  .brand<'FechaLima'>();
export type FechaLima = z.infer<typeof FechaLima>;

/** Hora del día en Lima, `HH:mm`, de `00:00` a `23:59`. */
export const HoraLima = z
  .string({ error: erroresValor.HORA_INVALIDA })
  .regex(/^(?:[01]\d|2[0-3]):[0-5]\d$/, { error: erroresValor.HORA_INVALIDA })
  .brand<'HoraLima'>();
export type HoraLima = z.infer<typeof HoraLima>;

/**
 * Convierte un valor cualquiera en `FechaLima`.
 * @throws ErrorValor `FECHA_INVALIDA`
 */
export function fechaLima(valor: unknown): FechaLima {
  void valor;
  throw new Error('no implementado');
}

/**
 * Convierte un valor cualquiera en `HoraLima`.
 * @throws ErrorValor `HORA_INVALIDA`
 */
export function horaLima(valor: unknown): HoraLima {
  void valor;
  throw new Error('no implementado');
}
