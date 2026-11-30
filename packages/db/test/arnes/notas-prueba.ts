// Spec 004 · Tabla de tienda de prueba, declarada con `tablaDeTienda` (decisión 5, opción A).
// Su SQL está en test/migraciones/0001_notas_prueba.sql. Archivo aparte del índice del arnés:
// importarlo ejecuta `tablaDeTienda`, que en el esqueleto de T1 aún lanza «no implementado».
import { text, uuid } from 'drizzle-orm/pg-core';
import { tablaDeTienda } from '../../src/tablas.js';

export const notasPrueba = tablaDeTienda('notas_prueba', {
  id: uuid('id').primaryKey(),
  texto: text('texto').notNull(),
});
