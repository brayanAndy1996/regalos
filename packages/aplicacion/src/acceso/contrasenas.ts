/** Mínimo de 8 y lista local de comunes (PA-1): lanza `CONTRASENA_DEBIL`. */
export function exigirContrasenaFuerte(contrasena: string): void {
  void contrasena;
  throw new Error('no implementado');
}

/** argon2id con m = 19456 KiB, t = 2, p = 1. */
export async function hashearContrasena(contrasena: string): Promise<string> {
  void contrasena;
  throw new Error('no implementado');
}

/** Verifica contra el hash; con `hash` ausente verifica contra el hash ficticio (mismo costo, CA-2). */
export async function verificarContrasena(hash: string | null, contrasena: string): Promise<boolean> {
  void hash;
  void contrasena;
  throw new Error('no implementado');
}
