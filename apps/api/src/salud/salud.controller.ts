import { Controller } from '@nestjs/common';
import { Implement, implement } from '@orpc/nest';
import { contrato } from '@regalos/contracts';
import { comprobarConexion } from '@regalos/db';

@Controller()
export class SaludController {
  @Implement(contrato.salud)
  salud() {
    return implement(contrato.salud).handler(async () => ({
      estado: 'ok' as const,
      base: (await comprobarConexion()) ? ('ok' as const) : ('error' as const),
    }));
  }
}
