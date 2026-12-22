/**
 * Errores de valor (spec 006): un monto, porcentaje, texto o fecha que no sirve.
 * Lista cerrada con mensaje fijo: nunca repite la entrada. No son errores de la
 * API; el estado HTTP de los que llegan a un cliente está en `errores.ts`.
 * Este archivo no importa nada: `textos.ts` lo usa también en el navegador.
 */
export const erroresValor = {
  MONTO_INVALIDO: 'El monto debe estar entre S/ 0.00 y S/ 21,474,836.47.',
  PORCENTAJE_INVALIDO: 'El porcentaje debe estar entre 0 % y 100 %, con dos decimales como máximo.',
  CANTIDAD_INVALIDA: 'La cantidad debe ser un número entero, desde 0.',
  TIENDAS_INVALIDAS: 'El número de tiendas debe ser entero, desde 1.',
  PEDIDO_SIN_SUBPEDIDOS: 'El pedido debe tener al menos un subpedido.',
  TEXTO_DE_MONTO_INVALIDO: 'Escribe el monto con números, por ejemplo 12.50.',
  COMA_DECIMAL: 'Usa punto para los céntimos, por ejemplo 12.50.',
  FECHA_INVALIDA: 'La fecha no es válida.',
  HORA_INVALIDA: 'La hora no es válida.',
  INSTANTE_INVALIDO: 'La fecha y hora no son válidas.',
  VIGENCIA_INVALIDA: 'El fin debe ser posterior al inicio.',
} as const;

export type CodigoErrorValor = keyof typeof erroresValor;

/** Falla de un valor. Se distingue por `codigo`; `message` sale de la lista. */
export class ErrorValor extends Error {
  override readonly name = 'ErrorValor';
  readonly codigo: CodigoErrorValor;

  constructor(codigo: CodigoErrorValor) {
    super(erroresValor[codigo]);
    this.codigo = codigo;
  }
}
