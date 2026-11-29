import { noImplementado } from '../entorno.js';

export interface ErrorSeguro {
  tipo: string;
  codigo?: string;
}

export function serializarError(_e: unknown): ErrorSeguro {
  return noImplementado(_e);
}
