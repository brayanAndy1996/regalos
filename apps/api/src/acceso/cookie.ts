/** Nombre de la cookie de sesión: `__Host-` exige `Secure`, `Path=/` y ningún `Domain` (spec 005, CA-1). */
export const NOMBRE_COOKIE = '__Host-sesion';

/** Largo máximo de la cabecera `Cookie` que se mira; más que esto no puede ser una sesión válida. */
const LARGO_MAXIMO_CABECERA = 8192;

/**
 * Valor de la cookie `__Host-sesion` de la cabecera `Cookie`, o `undefined` si falta, viene repetida o la cabecera
 * es enorme. Con dos cookies del mismo nombre no se elige una: se niega (plan, «Entrada hostil»).
 */
export function leerCookieDeSesion(cabecera: string | undefined): string | undefined {
  if (cabecera === undefined || cabecera.length > LARGO_MAXIMO_CABECERA) return undefined;
  const encontradas: string[] = [];
  for (const parte of cabecera.split(';')) {
    const igual = parte.indexOf('=');
    if (igual === -1) continue;
    if (parte.slice(0, igual).trim() === NOMBRE_COOKIE) encontradas.push(parte.slice(igual + 1).trim());
  }
  return encontradas.length === 1 ? encontradas[0] : undefined;
}

/** Línea `Set-Cookie` de una sesión nueva: dura hasta `vence_en` (`maxAgeSegundos`). */
export function cookieDeSesionNueva(token: string, maxAgeSegundos: number): string {
  return `${NOMBRE_COOKIE}=${token}; Max-Age=${Math.max(0, maxAgeSegundos)}; Path=/; HttpOnly; Secure; SameSite=Lax`;
}

/** Línea `Set-Cookie` que borra la cookie de sesión. */
export function cookieBorrada(): string {
  return `${NOMBRE_COOKIE}=; Max-Age=0; Path=/; HttpOnly; Secure; SameSite=Lax`;
}
