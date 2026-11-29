import { noImplementado } from '../entorno.js';

export interface CamposFiltrados {
  permitidos: Record<string, unknown>;
  descartados: number;
}

export function filtrarCampos(_campos: Record<string, unknown> | undefined): CamposFiltrados {
  return noImplementado(_campos);
}

export function normalizarEvento(_evento: string): string {
  return noImplementado(_evento);
}
