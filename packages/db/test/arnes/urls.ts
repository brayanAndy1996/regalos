// Spec 004 · Arnés · URLs de los cuatro usuarios de Postgres de prueba (ADR 0019).
// Se leen con `esquemaPruebasDb` de @regalos/config (nunca `process.env` aquí: ADR 0016).
// La carga es perezosa: importar el arnés no lee la configuración ni abre conexiones.
import * as config from '@regalos/config';
import type { Entorno } from '@regalos/config';

/** Lo que el arnés espera de `esquemaPruebasDb` (variables en plan.md, «Variables»). */
export interface ConfigPruebasDb {
  entorno: Entorno;
  /** `DATABASE_URL`: regalos_app, la de la aplicación. */
  app: string;
  /** `DATABASE_URL_COLA`: regalos_cola (pg-boss). */
  cola: string;
  /** `DATABASE_URL_MIGRADOR`: regalos_migrador, dueño de las tablas. */
  migrador: string;
  /** `DATABASE_URL_ADMIN`: superusuario del contenedor, solo desarrollo y CI. */
  admin: string;
}

export type Usuario = 'app' | 'cola' | 'migrador' | 'admin';

let cargada: Readonly<ConfigPruebasDb> | undefined;

export function configPruebas(): Readonly<ConfigPruebasDb> {
  if (cargada) return cargada;
  const esquema = config.esquemaPruebasDb;
  if (!esquema) throw new Error('arnés: @regalos/config aún no exporta `esquemaPruebasDb` (spec 004, T3)');
  cargada = config.cargarConfig(esquema);
  return cargada;
}

export function urlDe(usuario: Usuario): string {
  return configPruebas()[usuario];
}
