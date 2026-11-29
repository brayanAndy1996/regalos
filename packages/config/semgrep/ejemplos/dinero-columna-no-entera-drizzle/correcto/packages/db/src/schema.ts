import { integer, pgTable, uuid } from 'drizzle-orm/pg-core';

export const precios = pgTable('precios', { id: uuid('id').primaryKey(), precioCentimos: integer('precio_centimos').notNull() });
