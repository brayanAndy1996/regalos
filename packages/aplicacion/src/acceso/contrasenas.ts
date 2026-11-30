import { hash, verify } from '@node-rs/argon2';
import { errorConNombre, LARGO_MINIMO_CONTRASENA } from '@regalos/contracts';

/** Parámetros de argon2id (PA-1; algoritmo por defecto de la biblioteca: argon2id). */
const PARAMETROS = { memoryCost: 19456, timeCost: 2, parallelism: 1 } as const;

/** Lista local y corta de contraseñas comunes (en minúsculas): no se consulta ningún servicio de filtraciones. */
const COMUNES: ReadonlySet<string> = new Set([
  '12345678',
  '123456789',
  '1234567890',
  '87654321',
  '11111111',
  '00000000',
  '12341234',
  '123123123',
  'contraseña',
  'contrasena',
  'contraseña1',
  'contrasena1',
  'contraseña123',
  'contrasena123',
  'password',
  'password1',
  'password123',
  'passw0rd',
  'qwertyui',
  'qwerty123',
  'qwertyuiop',
  'abcd1234',
  'abc12345',
  'iloveyou',
  '1q2w3e4r',
  'admin123',
  'administrador',
  'bienvenido',
  'bienvenida',
  'peru1234',
]);

/** Mínimo de 8 puntos de código y lista local de comunes (PA-1): lanza `CONTRASENA_DEBIL`. */
export function exigirContrasenaFuerte(contrasena: string): void {
  const normalizada = contrasena.normalize('NFC');
  if ([...normalizada].length < LARGO_MINIMO_CONTRASENA || COMUNES.has(normalizada.toLowerCase())) {
    throw errorConNombre('CONTRASENA_DEBIL');
  }
}

/** argon2id con m = 19456 KiB, t = 2, p = 1. */
export function hashearContrasena(contrasena: string): Promise<string> {
  return hash(contrasena.normalize('NFC'), PARAMETROS);
}

let ficticio: Promise<string> | undefined;

/** Hash que nadie puede igualar, con el mismo costo que uno real: se calcula una vez, la primera vez que hace falta. */
function hashFicticio(): Promise<string> {
  ficticio ??= hashearContrasena('contrasena-ficticia-que-nadie-usa');
  return ficticio;
}

/** Verifica contra el hash; con `hash` ausente verifica contra el hash ficticio (mismo costo, CA-2). */
export async function verificarContrasena(hashGuardado: string | null, contrasena: string): Promise<boolean> {
  const normalizada = contrasena.normalize('NFC');
  if (hashGuardado === null) {
    await verify(await hashFicticio(), normalizada);
    return false;
  }
  try {
    return await verify(hashGuardado, normalizada);
  } catch {
    return false;
  }
}
