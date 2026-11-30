import { createHash, randomBytes } from 'node:crypto';

const BYTES_DE_TOKEN = 32;
const FORMA_DE_TOKEN = /^[A-Za-z0-9_-]{43}$/;

/** Token de 32 bytes aleatorios en base64url (43 caracteres). */
export function generarToken(): string {
  return randomBytes(BYTES_DE_TOKEN).toString('base64url');
}

/** SHA-256 del token, como se guarda en la base (nunca el token). */
export function hashDeToken(token: string): Buffer {
  return createHash('sha256').update(token).digest();
}

/** `true` si el texto tiene la forma de un token (43 caracteres base64url); si no, ni se consulta la base. */
export function tieneFormaDeToken(texto: string): boolean {
  return FORMA_DE_TOKEN.test(texto);
}
