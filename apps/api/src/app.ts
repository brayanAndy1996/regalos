import { NestFactory } from '@nestjs/core';
import type { INestApplication } from '@nestjs/common';
import { crearLoggerNest } from '@regalos/config';
import { AppModule } from './app.module.js';
import type { OpcionesApp } from './opciones.js';

export type { OpcionesApp } from './opciones.js';

/** Crea la app de Nest sin escuchar en un puerto: `main.ts` la levanta y las pruebas la montan con un reloj simulado. */
export async function crearApp(opciones: OpcionesApp): Promise<INestApplication> {
  const app = await NestFactory.create(AppModule.registrar(opciones), {
    logger: crearLoggerNest(opciones.log),
    bufferLogs: true,
  });
  app.setGlobalPrefix('api');
  app.enableShutdownHooks();
  return app;
}
