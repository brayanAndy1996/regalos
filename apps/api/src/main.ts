import 'reflect-metadata';
import { cargarConfigOSalir, crearLogger, esquemaApi, instalarManejadoresProceso } from '@regalos/config';
import { relojDelSistema } from '@regalos/dominio';
import { crearApp } from './app.js';

const log = crearLogger({ servicio: 'api' });
instalarManejadoresProceso(log);
const config = cargarConfigOSalir(esquemaApi, log);

async function bootstrap() {
  const app = await crearApp({ config, reloj: relojDelSistema, log });
  await app.listen(config.puerto);
}
await bootstrap();
