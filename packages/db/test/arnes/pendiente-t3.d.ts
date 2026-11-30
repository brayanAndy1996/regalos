// Spec 004 · Contrato que el arnés espera de @regalos/config mientras T3 no agrega la exportación real.
// T3 (devops) borra este archivo al exportar `esquemaPruebasDb`; si no, el compilador marca la redeclaración.
import type { cargarConfig } from '@regalos/config';
import type { ConfigPruebasDb } from './urls.js';

declare module '@regalos/config' {
  export const esquemaPruebasDb: Parameters<typeof cargarConfig<ConfigPruebasDb>>[0];
}
