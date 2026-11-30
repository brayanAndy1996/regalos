import { NestFactory } from '@nestjs/core';
import type { NestExpressApplication } from '@nestjs/platform-express';
import { crearLoggerNest } from '@regalos/config';
import { limiteDeCuerpo } from './acceso/limite-cuerpo.js';
import { verificarAccesoDeLasRutas } from './acceso/verificar-rutas.js';
import { AppModule } from './app.module.js';
import type { OpcionesApp } from './opciones.js';

export type { OpcionesApp } from './opciones.js';

/** Crea la app de Nest sin escuchar en un puerto: `main.ts` la levanta y las pruebas la montan con un reloj simulado. */
export async function crearApp(opciones: OpcionesApp): Promise<NestExpressApplication> {
  const app = await NestFactory.create<NestExpressApplication>(AppModule.registrar(opciones), {
    logger: crearLoggerNest(opciones.log),
    bufferLogs: true,
  });
  app.setGlobalPrefix('api');
  app.enableShutdownHooks();
  // Sin lista de proxies de confianza, `X-Forwarded-For` no cuenta: la IP es la del socket (plan, «Intentos»).
  const { proxyConfiable } = opciones.config;
  app.set('trust proxy', proxyConfiable.length > 0 ? [...proxyConfiable] : false);
  app.disable('x-powered-by');
  // Antes de cualquier lector de cuerpo (Nest registra sus parsers al iniciar): tipo y tamaño de lo que entra (H-44).
  app.use(limiteDeCuerpo);
  try {
    await app.init();
    await verificarAccesoDeLasRutas(app);
  } catch (error) {
    await app.close();
    throw error;
  }
  return app;
}
