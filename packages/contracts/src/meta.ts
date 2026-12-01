import { oc } from '@orpc/contract';
import type { Rol } from './acceso.js';
import { errores } from './errores.js';

/**
 * Declaración de acceso de cada ruta, en el contrato (plan de 005, «Acceso
 * declarado»). El guard global de la API la lee del procedimiento montado:
 * `'publico'` no pide sesión; una lista de roles pide sesión con uno de ellos.
 * Una ruta sin `acceso` no se monta (la API no arranca) y lo no declarado se niega.
 */
export interface MetaAcceso {
  readonly acceso?: 'publico' | readonly Rol[];
}

const base = oc.$meta<MetaAcceso>({});

/**
 * Ruta sin sesión. Puede dar `PROHIBIDO` si modifica y el `Origin` no es el
 * del panel.
 */
export function rutaPublica() {
  return base.errors({ PROHIBIDO: errores.PROHIBIDO }).meta({ acceso: 'publico' });
}

/**
 * Ruta que exige sesión con uno de los roles dados. Toda ruta no pública puede
 * dar `NO_AUTENTICADO` y `PROHIBIDO`.
 */
export function rutaPara(...roles: [Rol, ...Rol[]]) {
  return base
    .errors({ NO_AUTENTICADO: errores.NO_AUTENTICADO, PROHIBIDO: errores.PROHIBIDO })
    .meta({ acceso: Object.freeze([...new Set(roles)]) });
}
