// Spec 004 · Arnés · Guarda contra borrar o escribir en una base que no es la de pruebas (hallazgo H-28, A-12).
// Toda operación que escribe en la base (TRUNCATE de `limpiar`, `sembrar`, la migración de `notas_prueba`)
// pasa antes por `exigirBaseDePruebas`: se niega si el entorno no es `desarrollo` o `prueba`, si la URL no
// apunta a la base y al usuario de pruebas esperados y, ya conectada, si Postgres dice otra cosa
// (`current_database()`, `current_user`: un alias de pgbouncer o un archivo de servicio no la engañan).
// Los mensajes nombran base, usuario y servidor, nunca la contraseña.
import type { Entorno } from '@regalos/config';
import type pg from 'pg';
import type { Usuario } from './urls.js';

/** Entornos en los que el arnés puede escribir. Nunca `produccion`. */
export const ENTORNOS_DE_PRUEBA: readonly Entorno[] = ['desarrollo', 'prueba'];

/** Base de pruebas esperada: la de `pnpm dev:docker` y la del servicio de CI 2 (`PG_BASE`). */
export const BASE_DE_PRUEBAS = 'regalos';

/** Usuario esperado por cada URL del arnés (ADR 0019; `PG_ADMIN` de CI y `POSTGRES_USER` de infra/). */
export const USUARIOS_DE_PRUEBA: Readonly<Record<Usuario, string>> = {
  app: 'regalos_app',
  cola: 'regalos_cola',
  migrador: 'regalos_migrador',
  admin: 'regalos',
};

export class BaseNoEsDePruebas extends Error {
  constructor(operacion: string, motivo: string) {
    super(
      `arnés: me niego a ${operacion}: ${motivo}. El arnés solo escribe en la base «${BASE_DE_PRUEBAS}» de ` +
        `desarrollo o de CI (ENTORNO=${ENTORNOS_DE_PRUEBA.join(' o ')}); revisa ENTORNO y las DATABASE_URL*.`,
    );
    this.name = 'BaseNoEsDePruebas';
  }
}

interface Destino {
  base: string;
  usuario: string;
  servidor: string;
}

/** Base, usuario y servidor de una URL de Postgres, sin la contraseña. Sin base en la ruta, Postgres usa el usuario. */
function destinoDe(url: string): Destino {
  let u: URL;
  try {
    u = new URL(url);
  } catch {
    return { base: '', usuario: '', servidor: '(URL inválida)' };
  }
  const usuario = decodeURIComponent(u.username);
  const ruta = decodeURIComponent(u.pathname.replace(/^\//, ''));
  // Parámetros que cambian la base o el usuario por fuera de la ruta (libpq y `pg` los aceptan).
  const base = u.searchParams.get('dbname') ?? u.searchParams.get('database') ?? (ruta || usuario);
  const usuarioFinal = u.searchParams.get('user') ?? usuario;
  return { base, usuario: usuarioFinal, servidor: u.host || '(sin servidor)' };
}

/**
 * Comprueba, sin conectar, que el entorno es de pruebas y que la URL apunta a la base y al usuario esperados
 * para `quien`. Lanza `BaseNoEsDePruebas` con el motivo; no devuelve nada si todo está en orden.
 */
export function comprobarDestino(operacion: string, entorno: string, url: string, quien: Usuario): void {
  if (!(ENTORNOS_DE_PRUEBA as readonly string[]).includes(entorno)) {
    throw new BaseNoEsDePruebas(operacion, `el entorno es «${entorno}»`);
  }
  const d = destinoDe(url);
  const esperado = USUARIOS_DE_PRUEBA[quien];
  if (d.base !== BASE_DE_PRUEBAS) {
    throw new BaseNoEsDePruebas(operacion, `la base es «${d.base}» en ${d.servidor}, no «${BASE_DE_PRUEBAS}»`);
  }
  if (d.usuario !== esperado) {
    throw new BaseNoEsDePruebas(operacion, `el usuario es «${d.usuario}» en ${d.servidor}, no «${esperado}»`);
  }
}

/** Ya conectado: Postgres debe confirmar la misma base y el mismo usuario antes de escribir. */
export async function comprobarConexion(operacion: string, cliente: pg.Client, quien: Usuario): Promise<void> {
  const { rows } = await cliente.query<{ base: string; usuario: string }>(
    'SELECT current_database() AS base, current_user AS usuario',
  );
  const real = rows[0];
  const esperado = USUARIOS_DE_PRUEBA[quien];
  if (real?.base !== BASE_DE_PRUEBAS) {
    throw new BaseNoEsDePruebas(operacion, `Postgres dice que la base es «${real?.base ?? '?'}», no «${BASE_DE_PRUEBAS}»`);
  }
  if (real.usuario !== esperado) {
    throw new BaseNoEsDePruebas(operacion, `Postgres dice que el usuario es «${real.usuario}», no «${esperado}»`);
  }
}
