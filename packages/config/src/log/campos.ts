import { serializarError } from './errores.js';

export interface CamposFiltrados {
  permitidos: Record<string, unknown>;
  descartados: number;
}

const EVENTO = /^[a-z_]+(\.[a-z_]+)*$/;
// Sin dígitos en claves, contextos ni nombres de variables (A-1, A-4): no pueden llevar un celular.
const CLAVE_ID = /^[a-z][A-Za-z]*Id$/;
const UUID = /^[0-9a-fA-F]{8}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{12}$/;
const SENAL = /^SIG[A-Z0-9]+$/;
const CONTEXTO = /^[A-Za-z][A-Za-z_]{0,63}$/;
const VARIABLE = /^[A-Z][A-Z_]*$/;

// Cada validador devuelve el valor a emitir o `undefined` si el campo se descarta.
type Validador = (valor: unknown) => unknown;

function texto(patron: RegExp): Validador {
  return (v) => (typeof v === 'string' && patron.test(v) ? v : undefined);
}

function entero(min: number, max: number): Validador {
  return (v) => (Number.isInteger(v) && (v as number) >= min && (v as number) <= max ? v : undefined);
}

// Copia primero y valida la copia: un Proxy no puede cambiar lo que se emite tras validarlo.
function variables(v: unknown): unknown {
  if (!Array.isArray(v)) return undefined;
  const copia: unknown[] = Array.prototype.slice.call(v);
  return copia.every((x) => typeof x === 'string' && VARIABLE.test(x)) ? copia : undefined;
}

export const esContexto = (v: unknown): v is string => typeof v === 'string' && CONTEXTO.test(v);

const VALIDADORES = new Map<string, Validador>([
  ['duracionMs', entero(0, Number.MAX_SAFE_INTEGER)],
  ['codigoHttp', entero(100, 599)],
  ['puerto', entero(1, 65535)],
  ['senal', texto(SENAL)],
  ['contexto', texto(CONTEXTO)],
  ['variables', variables],
  ['error', (v) => serializarError(v)],
]);

const validarId = texto(UUID);

function validadorDe(clave: string): Validador | undefined {
  return VALIDADORES.get(clave) ?? (CLAVE_ID.test(clave) ? validarId : undefined);
}

// Lee un campo sin lanzar: un getter o un Proxy hostil cuenta como descartado (A-2).
function validarCampo(campos: Record<string, unknown>, clave: string): unknown {
  try {
    const validador = validadorDe(clave);
    return validador === undefined ? undefined : validador(campos[clave]);
  } catch {
    return undefined;
  }
}

function clavesPropias(campos: unknown): string[] | undefined {
  if (campos === undefined || campos === null) return [];
  try {
    return Object.keys(campos);
  } catch {
    return undefined;
  }
}

// Lista cerrada (P1): lo que no está o no cumple su validación se descarta y se cuenta.
// Solo claves propias enumerables; nunca lanza (A-2).
export function filtrarCampos(campos: Record<string, unknown> | undefined): CamposFiltrados {
  const permitidos: Record<string, unknown> = {};
  const claves = clavesPropias(campos);
  if (claves === undefined) return { permitidos, descartados: 1 };
  let descartados = 0;
  for (const clave of claves) {
    const validado = validarCampo(campos as Record<string, unknown>, clave);
    if (validado === undefined) descartados++;
    else permitidos[clave] = validado;
  }
  return { permitidos, descartados };
}

export function normalizarEvento(evento: unknown): string {
  return typeof evento === 'string' && EVENTO.test(evento) ? evento : 'evento.invalido';
}
