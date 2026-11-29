import { PgBoss } from 'pg-boss';
import { COLA_ECO } from '@regalos/aplicacion';
import { cargarConfigOSalir, crearLogger, esquemaWorker, instalarManejadoresProceso } from '@regalos/config';

const log = crearLogger({ servicio: 'worker' });
instalarManejadoresProceso(log);
const config = cargarConfigOSalir(esquemaWorker, log);

const boss = new PgBoss(config.baseDatosUrl);
boss.on('error', (e) => log.error('boss.error', { error: e }));

await boss.start();
await boss.createQueue(COLA_ECO);
await boss.work(COLA_ECO, async (trabajos) => {
  for (const t of trabajos) log.info('prueba.eco.procesado', { trabajoId: t.id });
});
log.info('worker.listo');

// El worker es un demonio: su vida no debe depender de los temporizadores internos de pg-boss.
const latido = setInterval(() => undefined, 2 ** 31 - 1);

let cerrando = false;
async function cerrar(senal: string) {
  if (cerrando) return;
  cerrando = true;
  log.info('worker.cerrando', { senal });
  await boss.stop({ graceful: true });
  log.info('worker.cerrado');
  clearInterval(latido);
  process.exit(0);
}
process.on('SIGTERM', () => void cerrar('SIGTERM'));
process.on('SIGINT', () => void cerrar('SIGINT'));
