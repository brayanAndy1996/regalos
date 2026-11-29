// VIOLA tiempo-timestamp-sin-zona-drizzle
import { pgTable, timestamp, uuid } from 'drizzle-orm/pg-core';

export const eventos = pgTable('eventos', { id: uuid('id').primaryKey(), creadoEn: timestamp('creado_en').notNull() });
