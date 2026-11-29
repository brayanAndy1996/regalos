import { z } from 'zod';
import { aplicarDefectos, type Entorno, esquemaEntorno } from './entorno.js';

export interface ConfigMigraciones {
  entorno: Entorno;
  baseDatosUrl: string;
}

export interface ConfigWorker {
  entorno: Entorno;
  baseDatosUrl: string;
}

export interface ConfigApi {
  entorno: Entorno;
  baseDatosUrl: string;
  puerto: number;
}

const URL_BASE_DATOS_LOCAL = 'postgres://regalos:regalos_dev@localhost:5432/regalos';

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

const DEFECTOS_BASE_DATOS = { local: { DATABASE_URL: URL_BASE_DATOS_LOCAL } };

export const esquemaWorker: z.ZodType<ConfigWorker, unknown> = z
  .preprocess(
    (fuente) => aplicarDefectos(fuente, ['DATABASE_URL'], DEFECTOS_BASE_DATOS),
    z.object({ ENTORNO: esquemaEntorno, DATABASE_URL: esquemaBaseDatosUrl }),
  )
  .transform((v) => ({ entorno: v.ENTORNO, baseDatosUrl: v.DATABASE_URL }));

export const esquemaMigraciones: z.ZodType<ConfigMigraciones, unknown> = esquemaWorker;

export const esquemaApi: z.ZodType<ConfigApi, unknown> = z
  .preprocess(
    (fuente) => aplicarDefectos(fuente, ['DATABASE_URL', 'PORT'], { ...DEFECTOS_BASE_DATOS, siempre: { PORT: '3000' } }),
    z.object({ ENTORNO: esquemaEntorno, DATABASE_URL: esquemaBaseDatosUrl, PORT: esquemaPuerto }),
  )
  .transform((v) => ({ entorno: v.ENTORNO, baseDatosUrl: v.DATABASE_URL, puerto: v.PORT }));
