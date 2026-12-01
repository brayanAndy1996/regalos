import { Module, type DynamicModule } from '@nestjs/common';
import { APP_FILTER, APP_GUARD, DiscoveryModule } from '@nestjs/core';
import { ORPCModule } from '@orpc/nest';
import { AccesoController } from './acceso/acceso.controller.js';
import { AccesoGuard } from './acceso/acceso.guard.js';
import { FiltroDeErrores } from './acceso/filtro-errores.js';
import { interceptorDeErrores } from './acceso/interceptor-orpc.js';
import { DEPS_ACCESO, type DepsAcceso } from './acceso/tipos.js';
import { OPCIONES_APP, type OpcionesApp } from './opciones.js';
import { SaludController } from './salud/salud.controller.js';

@Module({
  imports: [DiscoveryModule],
  controllers: [SaludController, AccesoController],
  providers: [
    // El guard es global: ninguna ruta se monta sin pasar por él (spec 005, CA-17).
    { provide: APP_GUARD, useClass: AccesoGuard },
    { provide: APP_FILTER, useClass: FiltroDeErrores },
    {
      provide: DEPS_ACCESO,
      inject: [OPCIONES_APP],
      useFactory: (opciones: OpcionesApp): DepsAcceso => ({
        reloj: opciones.reloj,
        log: opciones.log,
        panelUrl: opciones.config.panelUrl,
      }),
    },
  ],
})
export class AppModule {
  /** Módulo con las opciones de `crearApp` disponibles para inyectar (`OPCIONES_APP`). */
  static registrar(opciones: OpcionesApp): DynamicModule {
    return {
      module: AppModule,
      imports: [ORPCModule.forRoot({ interceptors: [interceptorDeErrores()] })],
      providers: [{ provide: OPCIONES_APP, useValue: opciones }],
      exports: [OPCIONES_APP],
    };
  }
}
