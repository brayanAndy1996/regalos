import { serializarError } from './errores.js';

export interface CamposFiltrados {
  permitidos: Record<string, unknown>;
  descartados: number;
}

const EVENTO = /^[a-z_]+(\.[a-z_]+)*$/;
// Sin dígitos en claves, contextos ni nombres de variables (A-1, A-4): no pueden llevar un celular.
const CLAVE_ID = /^[a-z][A-Za-z]*Id$/;
const UUID = /^[0-9a-fA-F]{8}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{12}$/;
// Lista cerrada de señales de proceso (B-1): un texto libre tras `SIG` podría llevar un celular.
const SENALES: ReadonlySet<unknown> = new Set(['SIGTERM', 'SIGINT', 'SIGHUP', 'SIGQUIT', 'SIGUSR1', 'SIGUSR2']);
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

// Más nombres que esto no caben en un `config.invalida` real; se acota antes de recorrer (B-3).
const MAX_VARIABLES = 50;

function variable(v: unknown, indice: number): string | undefined {
  const descriptor = Object.getOwnPropertyDescriptor(v, indice);
  if (descriptor === undefined || !('value' in descriptor)) return undefined;
  const x: unknown = descriptor.value;
  return typeof x === 'string' && VARIABLE.test(x) ? x : undefined;
}

// Copia plana y propia en un arreglo nuevo (B-2): sin `slice` ni `Symbol.species` ni métodos del arreglo
// recibido; solo índices propios con valor (sin getters ni huecos), cada uno leído una vez y validado.
function variables(v: unknown): unknown {
  if (!Array.isArray(v)) return undefined;
  const longitud: unknown = v.length;
  if (typeof longitud !== 'number' || !Number.isInteger(longitud) || longitud < 0 || longitud > MAX_VARIABLES) {
    return undefined;
  }
  const copia: string[] = [];
  for (let i = 0; i < longitud; i++) {
    const x = variable(v, i);
    if (x === undefined) return undefined;
    copia.push(x);
  }
  return copia;
}

export const esContexto = (v: unknown): v is string => typeof v === 'string' && CONTEXTO.test(v);

const VALIDADORES = new Map<string, Validador>([
  ['duracionMs', entero(0, Number.MAX_SAFE_INTEGER)],
  ['codigoHttp', entero(100, 599)],
  ['puerto', entero(1, 65535)],
  ['senal', (v) => (SENALES.has(v) ? v : undefined)],
  ['contexto', texto(CONTEXTO)],
  // Acceso (CA-19): `rol` (dueno, vendedor, …) y `motivo` (código de la falla) son identificadores sin dígitos.
  ['rol', texto(CONTEXTO)],
  ['motivo', texto(CONTEXTO)],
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
