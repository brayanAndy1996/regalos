import { index, pgTable, uuid } from 'drizzle-orm/pg-core';
import type { BuildExtraConfigColumns } from 'drizzle-orm';
import type { PgColumnBuilderBase, PgTableExtraConfigValue } from 'drizzle-orm/pg-core';

type Columnas = Record<string, PgColumnBuilderBase>;

/**
 * Índices y restricciones extra: en la forma de arreglo (la actual de Drizzle) o en la de objeto
 * (la anterior); ambas se pasan a Drizzle como arreglo.
 */
type Extra<N extends string, C extends Columnas> = (
  self: BuildExtraConfigColumns<N, C, 'pg'>,
) => PgTableExtraConfigValue[] | Record<string, PgTableExtraConfigValue>;

function columnaTienda() {
  return { tienda_id: uuid('tienda_id').notNull() };
}
type ColumnaTienda = ReturnType<typeof columnaTienda>;

function comoArreglo(valor: ReturnType<Extra<string, Columnas>> | undefined): PgTableExtraConfigValue[] {
  if (valor === undefined) return [];
  return Array.isArray(valor) ? valor : Object.values(valor);
}

/** Tabla de tienda: agrega `tienda_id uuid not null` e índice que empieza por él. Las políticas van en SQL. */
export function tablaDeTienda<N extends string, C extends Columnas>(
  nombre: N,
  columnas: C,
  extra?: Extra<N, C & ColumnaTienda>,
) {
  const todas: C & ColumnaTienda = { ...columnas, ...columnaTienda() };
  return pgTable(nombre, todas, (t) => [index(`${nombre}_tienda_id_idx`).on(t.tienda_id), ...comoArreglo(extra?.(t))]);
}

/** Tabla global (sin `tienda_id`); su RLS también va en SQL. */
export function tablaGlobal<N extends string, C extends Columnas>(nombre: N, columnas: C, extra?: Extra<N, C>) {
  return pgTable(nombre, columnas, (t) => comoArreglo(extra?.(t)));
}
