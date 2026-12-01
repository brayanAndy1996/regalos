import { ORPCError } from '@orpc/client';

/**
 * Errores con nombre de la API (ADR 0010). Cada uno con su estado HTTP y un
 * mensaje fijo para personas: nunca repite la entrada ni nombra tiendas,
 * usuarios o celulares. El cuerpo de la respuesta es `{ code, message }`.
 */
export const errores = {
  NO_AUTENTICADO: { status: 401, message: 'Inicia sesión para continuar.' },
  CREDENCIALES_INVALIDAS: { status: 401, message: 'El celular o la contraseña no son correctos.' },
  PROHIBIDO: { status: 403, message: 'No tienes permiso para hacer esto.' },
  ACCESO_SUSPENDIDO: { status: 403, message: 'Tu acceso está suspendido.' },
  NO_ENCONTRADO: { status: 404, message: 'No se encontró lo que buscas.' },
  CUPO_DE_ROL_LLENO: { status: 409, message: 'La tienda ya tiene un usuario con ese rol.' },
  CELULAR_EN_USO: { status: 409, message: 'Ese celular ya tiene una cuenta.' },
  ULTIMO_ADMINISTRADOR: { status: 409, message: 'Debe quedar al menos un administrador activo.' },
  CONTRASENA_DEBIL: {
    status: 400,
    message: 'La contraseña debe tener al menos 8 caracteres y no ser una de las más comunes.',
  },
  ENLACE_INVALIDO: { status: 400, message: 'El enlace no es válido o ya venció.' },
  DEMASIADOS_INTENTOS: { status: 429, message: 'Demasiados intentos. Vuelve a probar en 15 minutos.' },
} as const;

export type CodigoError = keyof typeof errores;

/**
 * Construye el error con nombre con su estado y mensaje fijos. Para lanzar
 * desde donde no se tiene el `errors` tipado del handler (guard, filtros):
 * un `ORPCError` con un código propio y sin estado saldría como 500.
 */
export function errorConNombre<C extends CodigoError>(codigo: C): ORPCError<C, undefined> {
  const { status, message } = errores[codigo];
  return new ORPCError(codigo, { status, message, defined: true });
}
