/** Token de 32 bytes aleatorios en base64url (43 caracteres). */
export function generarToken(): string {
  throw new Error('no implementado');
}

/** SHA-256 del token, como se guarda en la base (nunca el token). */
export function hashDeToken(token: string): Buffer {
  void token;
  throw new Error('no implementado');
}

/** `true` si el texto tiene la forma de un token (43 caracteres base64url); si no, ni se consulta la base. */
export function tieneFormaDeToken(texto: string): boolean {
  void texto;
  throw new Error('no implementado');
}
