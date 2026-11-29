// Script de desarrollo (CA-3): encola `prueba.eco` dentro de una transacción.
// Uso: pnpm --filter @regalos/api eco [--fallar]   (con --fallar la transacción revierte y no se encola nada)
import { PgBoss } from 'pg-boss';
import { COLA_ECO, encolarEco } from '@regalos/aplicacion';
import { cerrarDb, obtenerDb } from '@regalos/db';

const url = process.env.DATABASE_URL;
if (!url) throw new Error('Falta DATABASE_URL');
const fallar = process.argv.includes('--fallar');

const boss = new PgBoss(url);
await boss.start();
await boss.createQueue(COLA_ECO);
try {
  const r = await encolarEco(obtenerDb(), boss, { mensaje: 'hola', fallar });
  console.log(JSON.stringify({ evento: 'eco.encolado', ...r }));
} catch (e) {
  console.log(JSON.stringify({ evento: 'eco.revertido', mensaje: (e as Error).message }));
} finally {
  await boss.stop({ graceful: true });
  await cerrarDb();
}
