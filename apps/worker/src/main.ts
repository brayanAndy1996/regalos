import { PgBoss } from 'pg-boss';
import { COLA_ECO } from '@regalos/aplicacion';

const log = (evento: string, extra: Record<string, unknown> = {}) =>
  console.log(JSON.stringify({ nivel: 'info', evento, ...extra }));

const url = process.env.DATABASE_URL;
if (!url) throw new Error('Falta DATABASE_URL');

const boss = new PgBoss(url);
boss.on('error', (e) => console.error(JSON.stringify({ nivel: 'error', evento: 'boss.error', mensaje: e.message })));

await boss.start();
await boss.createQueue(COLA_ECO);
await boss.work(COLA_ECO, async (trabajos) => {
  for (const t of trabajos) log('prueba.eco.procesado', { trabajoId: t.id });
});
log('worker.listo');

let cerrando = false;
async function cerrar(senal: string) {
  if (cerrando) return;
  cerrando = true;
  log('worker.cerrando', { senal });
  await boss.stop({ graceful: true });
  log('worker.cerrado');
  process.exit(0);
}
process.on('SIGTERM', () => void cerrar('SIGTERM'));
process.on('SIGINT', () => void cerrar('SIGINT'));
