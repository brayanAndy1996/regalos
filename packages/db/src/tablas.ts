import { pgTable } from 'drizzle-orm/pg-core';
import type { PgColumnBuilderBase } from 'drizzle-orm/pg-core';
import { noImplementado } from './pendiente.js';

type Columnas = Record<string, PgColumnBuilderBase>;
type Extra<N extends string, C extends Columnas> = Parameters<typeof pgTable<N, C>>[2];

/** Tabla de tienda: agrega `tienda_id uuid not null` e índice que empieza por él. Las políticas van en SQL. */
export function tablaDeTienda<N extends string, C extends Columnas>(
  nombre: N,
  columnas: C,
  extra?: Extra<N, C>,
): ReturnType<typeof pgTable<N, C>> {
  return noImplementado(nombre, columnas, extra);
}

/** Tabla global (sin `tienda_id`); su RLS también va en SQL. */
export function tablaGlobal<N extends string, C extends Columnas>(
  nombre: N,
  columnas: C,
  extra?: Extra<N, C>,
): ReturnType<typeof pgTable<N, C>> {
  return noImplementado(nombre, columnas, extra);
}
