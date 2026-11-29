export interface ErrorSeguro {
  tipo: string;
  codigo?: string;
}

const TIPO = /^[A-Z][A-Za-z0-9]{0,63}$/;
// SQLSTATE (5 caracteres) o código de Node (ECONNRESET, ERR_INVALID_ARG_TYPE).
const CODIGO = /^(?:[0-9A-Z]{5}|E[A-Z_]+)$/;

function tipoDe(e: Error): string {
  const constructor: unknown = (e as { constructor?: unknown }).constructor;
  const nombre: unknown = typeof constructor === 'function' ? constructor.name : undefined;
  return typeof nombre === 'string' && TIPO.test(nombre) ? nombre : 'Error';
}

// Solo tipo y codigo: nunca message, stack, detail, cause ni otras propiedades (P2, P8).
export function serializarError(e: unknown): ErrorSeguro {
  if (!(e instanceof Error)) return { tipo: 'NoError' };
  const tipo = tipoDe(e);
  const code: unknown = (e as { code?: unknown }).code;
  if (code === undefined || code === null) return { tipo };
  return { tipo, codigo: typeof code === 'string' && CODIGO.test(code) ? code : 'desconocido' };
}
