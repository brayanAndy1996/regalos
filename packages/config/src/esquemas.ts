import { z } from 'zod';
import { aplicarDefectos, type Entorno, esquemaEntorno } from './entorno.js';

/** Conexión de la aplicación (`regalos_app`): la usa `@regalos/db` para sus envoltorios. */
export interface ConfigDb {
  entorno: Entorno;
  baseDatosUrl: string;
}

/** Migraciones: `baseDatosUrl` es `regalos_migrador`; `colaUrl` es `regalos_cola` (esquema de pg-boss). */
export interface ConfigMigraciones {
  entorno: Entorno;
  baseDatosUrl: string;
  colaUrl: string;
}

/** Worker: `baseDatosUrl` es `regalos_app`; `colaUrl` es `regalos_cola` (pg-boss). */
export interface ConfigWorker {
  entorno: Entorno;
  baseDatosUrl: string;
  colaUrl: string;
}

/** URLs de los cuatro usuarios de Postgres para las pruebas con base real (ADR 0019); solo `desarrollo` y `prueba`. */
export interface ConfigPruebasDb {
  entorno: Entorno;
  /** `DATABASE_URL`: `regalos_app`. */
  app: string;
  /** `DATABASE_URL_COLA`: `regalos_cola`. */
  cola: string;
  /** `DATABASE_URL_MIGRADOR`: `regalos_migrador`. */
  migrador: string;
  /** `DATABASE_URL_ADMIN`: superusuario del contenedor. */
  admin: string;
}

export interface ConfigApi {
  entorno: Entorno;
  baseDatosUrl: string;
  puerto: number;
}

// Valores locales por usuario (ADR 0019); `infra/postgres/usuarios.sh` crea los usuarios con estas mismas
// contraseñas de desarrollo. Fuera de producción solamente: en producción cada URL es obligatoria.
const BASE_LOCAL = 'localhost:5432/regalos';
const URL_APP_LOCAL = `postgres://regalos_app:regalos_app_dev@${BASE_LOCAL}`;
const URL_COLA_LOCAL = `postgres://regalos_cola:regalos_cola_dev@${BASE_LOCAL}`;
const URL_MIGRADOR_LOCAL = `postgres://regalos_migrador:regalos_migrador_dev@${BASE_LOCAL}`;
const URL_ADMIN_LOCAL = `postgres://regalos:regalos_dev@${BASE_LOCAL}`;

function esUrlBaseDatos(valor: string): boolean {
  try {
    const url = new URL(valor);
    return ['postgres:', 'postgresql:'].includes(url.protocol) && (url.port === '' || Number(url.port) >= 1);
  } catch {
    return false;
  }
}

const esquemaBaseDatosUrl = z.string().refine(esUrlBaseDatos);

const esquemaPuerto = z
  .string()
  .refine((valor) => /^\d+$/.test(valor) && Number(valor) >= 1 && Number(valor) <= 65535)
  .transform(Number);

const DEFECTOS_APP = { local: { DATABASE_URL: URL_APP_LOCAL } };
const DEFECTOS_APP_Y_COLA = { local: { DATABASE_URL: URL_APP_LOCAL, DATABASE_URL_COLA: URL_COLA_LOCAL } };
const DEFECTOS_MIGRACIONES = { local: { DATABASE_URL: URL_MIGRADOR_LOCAL, DATABASE_URL_COLA: URL_COLA_LOCAL } };
const DEFECTOS_PRUEBAS = {
  local: {
    DATABASE_URL: URL_APP_LOCAL,
    DATABASE_URL_COLA: URL_COLA_LOCAL,
    DATABASE_URL_MIGRADOR: URL_MIGRADOR_LOCAL,
    DATABASE_URL_ADMIN: URL_ADMIN_LOCAL,
  },
};

export const esquemaDb: z.ZodType<ConfigDb, unknown> = z
  .preprocess(
    (fuente) => aplicarDefectos(fuente, ['DATABASE_URL'], DEFECTOS_APP),
    z.object({ ENTORNO: esquemaEntorno, DATABASE_URL: esquemaBaseDatosUrl }),
  )
  .transform((v) => ({ entorno: v.ENTORNO, baseDatosUrl: v.DATABASE_URL }));

export const esquemaWorker: z.ZodType<ConfigWorker, unknown> = z
  .preprocess(
    (fuente) => aplicarDefectos(fuente, ['DATABASE_URL', 'DATABASE_URL_COLA'], DEFECTOS_APP_Y_COLA),
    z.object({ ENTORNO: esquemaEntorno, DATABASE_URL: esquemaBaseDatosUrl, DATABASE_URL_COLA: esquemaBaseDatosUrl }),
  )
  .transform((v) => ({ entorno: v.ENTORNO, baseDatosUrl: v.DATABASE_URL, colaUrl: v.DATABASE_URL_COLA }));

export const esquemaMigraciones: z.ZodType<ConfigMigraciones, unknown> = z
  .preprocess(
    (fuente) => aplicarDefectos(fuente, ['DATABASE_URL', 'DATABASE_URL_COLA'], DEFECTOS_MIGRACIONES),
    z.object({ ENTORNO: esquemaEntorno, DATABASE_URL: esquemaBaseDatosUrl, DATABASE_URL_COLA: esquemaBaseDatosUrl }),
  )
  .transform((v) => ({ entorno: v.ENTORNO, baseDatosUrl: v.DATABASE_URL, colaUrl: v.DATABASE_URL_COLA }));

export const esquemaApi: z.ZodType<ConfigApi, unknown> = z
  .preprocess(
    (fuente) => aplicarDefectos(fuente, ['DATABASE_URL', 'PORT'], { ...DEFECTOS_APP, siempre: { PORT: '3000' } }),
    z.object({ ENTORNO: esquemaEntorno, DATABASE_URL: esquemaBaseDatosUrl, PORT: esquemaPuerto }),
  )
  .transform((v) => ({ entorno: v.ENTORNO, baseDatosUrl: v.DATABASE_URL, puerto: v.PORT }));

const ENTORNOS_DE_PRUEBA: readonly Entorno[] = ['desarrollo', 'prueba'];

export const esquemaPruebasDb: z.ZodType<ConfigPruebasDb, unknown> = z
  .preprocess(
    (fuente) =>
      aplicarDefectos(
        fuente,
        ['DATABASE_URL', 'DATABASE_URL_COLA', 'DATABASE_URL_MIGRADOR', 'DATABASE_URL_ADMIN'],
        DEFECTOS_PRUEBAS,
      ),
    z.object({
      ENTORNO: esquemaEntorno,
      DATABASE_URL: esquemaBaseDatosUrl,
      DATABASE_URL_COLA: esquemaBaseDatosUrl,
      DATABASE_URL_MIGRADOR: esquemaBaseDatosUrl,
      DATABASE_URL_ADMIN: esquemaBaseDatosUrl,
    }),
  )
  // Solo desarrollo y prueba: el arnés hace TRUNCATE como superusuario y aplica migraciones de prueba, así que con
  // `ENTORNO=produccion` (o cualquier otro) la carga falla y nombra `ENTORNO` (spec 004, A-12). Va en el `transform`
  // para que, sin URLs, el error siga nombrando primero las variables que faltan.
  .transform((v, ctx) => {
    if (!ENTORNOS_DE_PRUEBA.includes(v.ENTORNO)) {
      ctx.issues.push({ code: 'custom', path: ['ENTORNO'], message: 'solo desarrollo o prueba', input: v.ENTORNO });
      return z.NEVER;
    }
    return v;
  })
  .transform((v) => ({
    entorno: v.ENTORNO,
    app: v.DATABASE_URL,
    cola: v.DATABASE_URL_COLA,
    migrador: v.DATABASE_URL_MIGRADOR,
    admin: v.DATABASE_URL_ADMIN,
  }));
