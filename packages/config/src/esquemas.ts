import { z } from 'zod';
import { type Entorno, noImplementado } from './entorno.js';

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

export const esquemaApi: z.ZodType<ConfigApi, unknown> = z.custom<ConfigApi>(() => noImplementado());
export const esquemaWorker: z.ZodType<ConfigWorker, unknown> = z.custom<ConfigWorker>(() =>
  noImplementado(),
);
export const esquemaMigraciones: z.ZodType<ConfigMigraciones, unknown> = z.custom<ConfigMigraciones>(
  () => noImplementado(),
);
