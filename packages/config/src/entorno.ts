import { z } from 'zod';

export type Entorno = 'desarrollo' | 'prueba' | 'produccion';

export const esquemaEntorno = z.enum(['desarrollo', 'prueba', 'produccion']);

/** Defectos de una variable: `local` rige fuera de producción; `siempre` rige en todo entorno. */
export interface Defectos {
  local?: Record<string, string>;
  siempre?: Record<string, string>;
}

/**
 * Toma solo las variables que el esquema declara (`claves`) y les aplica los defectos según `ENTORNO`.
 * `ENTORNO` ausente es `desarrollo`. En producción las variables sin defecto en `siempre` son obligatorias.
 */
export function aplicarDefectos(fuente: unknown, claves: readonly string[], defectos: Defectos): Record<string, unknown> {
  const origen = typeof fuente === 'object' && fuente !== null ? (fuente as Record<string, unknown>) : {};
  const entorno = origen.ENTORNO ?? 'desarrollo';
  const resultado: Record<string, unknown> = { ENTORNO: entorno };
  for (const clave of claves) {
    const valor = origen[clave];
    if (valor !== undefined) {
      resultado[clave] = valor;
    } else if (defectos.siempre && clave in defectos.siempre) {
      resultado[clave] = defectos.siempre[clave];
    } else if (entorno !== 'produccion' && defectos.local && clave in defectos.local) {
      resultado[clave] = defectos.local[clave];
    }
  }
  return resultado;
}
