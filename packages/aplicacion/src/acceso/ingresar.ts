import type { UsuarioSesion } from '@regalos/contracts';
import type { DepsAcceso } from './tipos.js';

export interface EntradaIngresar {
  /** Texto del celular tal como lo escribió la persona (se normaliza aquí). */
  readonly celular: string;
  readonly contrasena: string;
  /** IP del cliente según `req.ip` con el proxy de confianza (nunca `X-Forwarded-For` crudo). */
  readonly ip: string;
}

export interface SalidaIngresar {
  readonly usuario: UsuarioSesion;
  /** Token de la cookie `__Host-sesion`; solo viaja en `Set-Cookie`. */
  readonly token: string;
  readonly venceEn: Date;
}

/** Ingreso con celular y contraseña: reserva el intento, argon2, estados y sesión nueva. */
export async function ingresar(deps: DepsAcceso, entrada: EntradaIngresar): Promise<SalidaIngresar> {
  void deps;
  void entrada;
  throw new Error('no implementado');
}
