// VIOLA dinero-columna-no-entera-drizzle
import { numeric, pgTable, uuid } from 'drizzle-orm/pg-core';

export const precios = pgTable('precios', { id: uuid('id').primaryKey(), precio: numeric('precio', { precision: 10, scale: 2 }) });
