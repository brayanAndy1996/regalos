export interface ErrorSeguro {
  tipo: string;
  codigo?: string;
}

// Sin dígitos (A-4): el nombre de una clase no puede llevar un celular.
const TIPO = /^[A-Z][A-Za-z]{0,63}$/;
// SQLSTATE (5 caracteres) o código de Node (ECONNRESET, ERR_INVALID_ARG_TYPE).
const CODIGO = /^(?:[0-9A-Z]{5}|E[A-Z_]+)$/;
// Errores revisados en la cadena de `cause`, contando el primero (A-3).
const PROFUNDIDAD_MAXIMA = 5;

function tipoDe(e: Error): string {
  const constructor: unknown = (e as { constructor?: unknown }).constructor;
  const nombre: unknown = typeof constructor === 'function' ? constructor.name : undefined;
  return typeof nombre === 'string' && TIPO.test(nombre) ? nombre : 'Error';
}

// Primer `code` válido de la cadena de `cause`; `desconocido` si alguno trae un `code` inválido; sin ciclos (A-3).
function codigoDe(e: Error): string | undefined {
  const vistos = new Set<unknown>();
  let actual: unknown = e;
  let codigo: string | undefined;
  while (actual instanceof Error && !vistos.has(actual) && vistos.size < PROFUNDIDAD_MAXIMA) {
    vistos.add(actual);
    const code: unknown = (actual as { code?: unknown }).code;
    if (typeof code === 'string' && CODIGO.test(code)) return code;
    if (code !== undefined && code !== null) codigo = 'desconocido';
    actual = (actual as { cause?: unknown }).cause;
  }
  return codigo;
}

function serializar(e: unknown): ErrorSeguro {
  if (!(e instanceof Error)) return { tipo: 'NoError' };
  const tipo = tipoDe(e);
  let codigo: string | undefined;
  try {
    codigo = codigoDe(e);
  } catch {
    codigo = 'desconocido';
  }
  return codigo === undefined ? { tipo } : { tipo, codigo };
}

// Solo tipo y codigo: nunca message, stack, detail, cause ni otras propiedades (P2, P8).
// Nunca lanza: ante getters o un Proxy hostil degrada a { tipo: 'Error' } (A-2).
export function serializarError(e: unknown): ErrorSeguro {
  try {
    return serializar(e);
  } catch {
    return { tipo: 'Error' };
  }
}
