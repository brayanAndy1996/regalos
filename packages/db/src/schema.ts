// Esquema Drizzle. Las políticas, `FORCE ROW LEVEL SECURITY` y las vistas van en SQL a mano (ADR 0019).
import { sql } from 'drizzle-orm';
import { check, text, timestamp, uuid } from 'drizzle-orm/pg-core';
import { tablaGlobal } from './tablas.js';

/** Tiendas (global, con RLS: cada tienda ve solo la suya; migración 0002). */
export const tiendas = tablaGlobal(
  'tiendas',
  {
    id: uuid('id').primaryKey().default(sql`uuidv7()`),
    nombre: text('nombre').notNull(),
    estado: text('estado', { enum: ['activa', 'suspendida'] }).notNull(),
    creada_en: timestamp('creada_en', { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [check('tiendas_estado_check', sql`${t.estado} IN ('activa', 'suspendida')`)],
);

export * from './acceso.js';
