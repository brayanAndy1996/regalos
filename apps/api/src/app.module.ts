import { Module, type DynamicModule } from '@nestjs/common';
import { ORPCModule } from '@orpc/nest';
import { AccesoController } from './acceso/acceso.controller.js';
import { OPCIONES_APP, type OpcionesApp } from './opciones.js';
import { SaludController } from './salud/salud.controller.js';

@Module({
  imports: [ORPCModule.forRoot({})],
  controllers: [SaludController, AccesoController],
})
export class AppModule {
  /** Módulo con las opciones de `crearApp` disponibles para inyectar (`OPCIONES_APP`). */
  static registrar(opciones: OpcionesApp): DynamicModule {
    return {
      module: AppModule,
      providers: [{ provide: OPCIONES_APP, useValue: opciones }],
      exports: [OPCIONES_APP],
    };
  }
}
