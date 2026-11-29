import { serializarError } from './errores.js';

export interface CamposFiltrados {
  permitidos: Record<string, unknown>;
  descartados: number;
}

const EVENTO = /^[a-z_]+(\.[a-z_]+)*$/;
const CLAVE_ID = /^[a-z][A-Za-z0-9]*Id$/;
const UUID = /^[0-9a-fA-F]{8}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{12}$/;
const SENAL = /^SIG[A-Z0-9]+$/;
const CONTEXTO = /^[A-Za-z][A-Za-z0-9_]{0,63}$/;
const VARIABLE = /^[A-Z][A-Z0-9_]*$/;

// Cada validador devuelve el valor a emitir o `undefined` si el campo se descarta.
type Validador = (valor: unknown) => unknown;

function texto(patron: RegExp): Validador {
  return (v) => (typeof v === 'string' && patron.test(v) ? v : undefined);
}

function entero(min: number, max: number): Validador {
  return (v) => (Number.isInteger(v) && (v as number) >= min && (v as number) <= max ? v : undefined);
}

export const esContexto = (v: unknown): v is string => typeof v === 'string' && CONTEXTO.test(v);

const VALIDADORES = new Map<string, Validador>([
  ['duracionMs', entero(0, Number.MAX_SAFE_INTEGER)],
  ['codigoHttp', entero(100, 599)],
  ['puerto', entero(1, 65535)],
  ['senal', texto(SENAL)],
  ['contexto', texto(CONTEXTO)],
  ['variables', (v) => (Array.isArray(v) && v.every((x) => typeof x === 'string' && VARIABLE.test(x)) ? [...(v as string[])] : undefined)],
  ['error', (v) => serializarError(v)],
]);

const validarId = texto(UUID);

function validadorDe(clave: string): Validador | undefined {
  return VALIDADORES.get(clave) ?? (CLAVE_ID.test(clave) ? validarId : undefined);
}

// Lista cerrada (P1): lo que no está o no cumple su validación se descarta y se cuenta.
export function filtrarCampos(campos: Record<string, unknown> | undefined): CamposFiltrados {
  const permitidos: Record<string, unknown> = {};
  let descartados = 0;
  for (const [clave, valor] of Object.entries(campos ?? {})) {
    const validado = validadorDe(clave)?.(valor);
    if (validado === undefined) descartados++;
    else permitidos[clave] = validado;
  }
  return { permitidos, descartados };
}

export function normalizarEvento(evento: string): string {
  return EVENTO.test(evento) ? evento : 'evento.invalido';
}
