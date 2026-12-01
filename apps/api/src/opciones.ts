import type { ConfigApi, Logger } from '@regalos/config';
import type { Reloj } from '@regalos/dominio';

/** Lo que `crearApp` necesita de afuera: la configuración, la hora y el logger (las pruebas montan la app con un reloj simulado). */
export interface OpcionesApp {
  readonly config: ConfigApi;
  readonly reloj: Reloj;
  readonly log: Logger;
}

/** Token de inyección de `OpcionesApp`. */
export const OPCIONES_APP = Symbol('OPCIONES_APP');
