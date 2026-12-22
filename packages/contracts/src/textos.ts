// Única conversión a hora de Lima y textos para personas (ADR 0024).
// No importa paquetes: corre igual en Node, en el navegador y en Expo.
import type { Centimos } from './dinero.js';
import type { FechaLima } from './tiempo.js';

/**
 * Milisegundos que se suman a un instante UTC para tener la hora de Lima en ese
 * momento: −18 000 000 hoy, −14 400 000 en los veranos con hora adelantada.
 * Sale de la base de zonas horarias, nunca de un valor fijo; antes de 1908 no
 * es un número entero de minutos.
 * @throws ErrorValor `INSTANTE_INVALIDO` con un `Date` inválido
 */
export function desfaseDeLima(instante: Date): number {
  void instante;
  throw new Error('no implementado');
}

/** Monto para personas: `S/ 1,250.00`, con espacio común (U+0020). */
export function formatearSoles(monto: Centimos): string {
  void monto;
  throw new Error('no implementado');
}

/**
 * Fecha y hora de Lima para personas: `14/02/2027, 3:30 p. m.`, con espacios comunes.
 * @throws ErrorValor `INSTANTE_INVALIDO` con un `Date` inválido o si el día de Lima no cabe en `FechaLima` (1900 a 9999)
 */
export function formatearFechaHora(instante: Date): string {
  void instante;
  throw new Error('no implementado');
}

/** Día de calendario para personas: `14/02/2027`. No pasa por UTC. */
export function formatearFecha(fecha: FechaLima): string {
  void fecha;
  throw new Error('no implementado');
}
