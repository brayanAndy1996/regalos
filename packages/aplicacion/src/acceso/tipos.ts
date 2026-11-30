import type { ContextoPlataforma, ContextoTienda } from '@regalos/db';
import type { Reloj } from '@regalos/dominio';
import type { Rol, UsuarioSesion } from '@regalos/contracts';

/** Campos que un log de acceso puede llevar (CA-19): nunca celular, contraseña, token, enlace, hash, nombre ni IP. */
export interface CamposLogAcceso {
  readonly usuarioId?: string;
  readonly rol?: Rol;
  readonly motivo?: string;
}

/** Lo que la capa de aplicación necesita del logger. */
export interface LogAcceso {
  info(evento: string, campos?: CamposLogAcceso): void;
  warn(evento: string, campos?: CamposLogAcceso): void;
}

/** Dependencias comunes de los casos de uso del acceso. */
export interface DepsAcceso {
  readonly reloj: Reloj;
  readonly log: LogAcceso;
  /** Origen del panel (`PANEL_URL`), sin ruta: base de los enlaces. */
  readonly panelUrl: string;
}

/** Quien pide, ya validado por el guard: la sesión, el usuario y el contexto que el guard construyó. */
export interface ActorAcceso {
  readonly usuario: UsuarioSesion;
  readonly sesionId: string;
  readonly contexto: ContextoTienda | ContextoPlataforma;
}

/** Resultado de validar la cookie de una petición. */
export interface SesionValida {
  readonly usuario: UsuarioSesion;
  readonly sesionId: string;
  /** Fin absoluto de la sesión (`vence_en`): hasta aquí dura la cookie. */
  readonly venceEn: Date;
}
