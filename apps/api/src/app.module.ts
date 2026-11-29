import { Module } from '@nestjs/common';
import { ORPCModule } from '@orpc/nest';
import { SaludController } from './salud/salud.controller.js';

@Module({
  imports: [ORPCModule.forRoot({})],
  controllers: [SaludController],
})
export class AppModule {}
