import { z } from 'zod';
import { erroresValor } from './errores-valor.js';

/** Tope de la columna `integer` de Postgres: S/ 21,474,836.47. Vale también para sumas y productos. */
export const MONTO_MAXIMO = 2_147_483_647;

const PORCENTAJE_MAXIMO = 10_000;

/** −0 cuenta como 0 y nunca sale de aquí. */
const sinCeroNegativo = (valor: number): number => (valor === 0 ? 0 : valor);

/**
 * Dinero en céntimos de sol: entero de 0 a `MONTO_MAXIMO` (ADR 0016).
 * La marca impide usar un `number` o el resultado de `a + b` donde se pide
 * dinero: la aritmética vive en `dominio/dinero`.
 */
export const Centimos = z
  .int({ error: erroresValor.MONTO_INVALIDO })
  .min(0, { error: erroresValor.MONTO_INVALIDO })
  .max(MONTO_MAXIMO, { error: erroresValor.MONTO_INVALIDO })
  .overwrite(sinCeroNegativo)
  .brand<'Centimos'>();
export type Centimos = z.infer<typeof Centimos>;

/** Porcentaje en puntos básicos: entero de 0 a 10000 (10 % = 1000; 8.5 % = 850). */
export const PuntosBasicos = z
  .int({ error: erroresValor.PORCENTAJE_INVALIDO })
  .min(0, { error: erroresValor.PORCENTAJE_INVALIDO })
  .max(PORCENTAJE_MAXIMO, { error: erroresValor.PORCENTAJE_INVALIDO })
  .overwrite(sinCeroNegativo)
  .brand<'PuntosBasicos'>();
export type PuntosBasicos = z.infer<typeof PuntosBasicos>;

/**
 * Convierte un valor cualquiera en `Centimos`. No convierte textos: `"1250"` es error.
 * @throws ErrorValor `MONTO_INVALIDO`
 */
export function centimos(valor: unknown): Centimos {
  void valor;
  throw new Error('no implementado');
}

/**
 * Convierte un valor cualquiera en `PuntosBasicos`.
 * @throws ErrorValor `PORCENTAJE_INVALIDO`
 */
export function puntosBasicos(valor: unknown): PuntosBasicos {
  void valor;
  throw new Error('no implementado');
}

/**
 * Lee un monto escrito por una persona. Admite espacios alrededor (U+0020 y
 * U+00A0), el prefijo `S/` o `S/.` en mayúscula o minúscula, y coma solo para
 * miles bien puestos. El punto separa los céntimos (1 o 2 dígitos).
 * @throws ErrorValor
 * - `COMA_DECIMAL`: dígitos, una sola coma y 1 o 2 dígitos finales (`12,50`).
 * - `MONTO_INVALIDO`: está bien escrito, pero pasa de `MONTO_MAXIMO`.
 * - `TEXTO_DE_MONTO_INVALIDO`: todo lo demás, y cualquier texto de más de 64 caracteres.
 */
export function parsearSoles(texto: string): Centimos {
  void texto;
  throw new Error('no implementado');
}
