import 'reflect-metadata';
import { NestFactory } from '@nestjs/core';
import { cargarConfigOSalir, crearLogger, crearLoggerNest, esquemaApi, instalarManejadoresProceso } from '@regalos/config';
import { AppModule } from './app.module.js';

const log = crearLogger({ servicio: 'api' });
instalarManejadoresProceso(log);
const config = cargarConfigOSalir(esquemaApi, log);

async function bootstrap() {
  const app = await NestFactory.create(AppModule, { logger: crearLoggerNest(log), bufferLogs: true });
  app.setGlobalPrefix('api');
  app.enableShutdownHooks();
  await app.listen(config.puerto);
}
await bootstrap();
