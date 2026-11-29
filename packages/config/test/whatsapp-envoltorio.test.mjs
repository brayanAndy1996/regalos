import regla from '../eslint-plugin-regalos/reglas/whatsapp-envoltorio.mjs';
import { nuevoProbador } from './ayuda-eslint.mjs';

nuevoProbador().run('whatsapp-envoltorio', regla, {
  valid: [
    // Corregido: se llama a enviarWhatsApp(), que es quien importa el cliente.
    { code: "import { enviarWhatsApp } from '../mensajeria/enviar-whatsapp.js';", filename: 'packages/aplicacion/src/pedidos/avisar.ts' },
    { code: "import { clienteMeta } from '@regalos/integraciones/meta';", filename: 'packages/aplicacion/src/mensajeria/enviar-whatsapp.ts' },
    { code: "import { x } from './cliente.js';", filename: 'packages/integraciones/src/meta/simulado.ts' },
  ],
  invalid: [
    { code: "import { clienteMeta } from '@regalos/integraciones/meta';", filename: 'packages/aplicacion/src/pedidos/avisar.ts', errors: [{ messageId: 'meta' }] },
    { code: "import { c } from '../../../integraciones/src/meta/cliente.js';", filename: 'apps/worker/src/x.ts', errors: [{ messageId: 'meta' }] },
    { code: "export * from '@regalos/integraciones/meta';", filename: 'packages/integraciones/src/index.ts', errors: [{ messageId: 'meta' }] },
    { code: "const m = await import('@regalos/integraciones/meta');", filename: 'apps/api/src/x.ts', errors: [{ messageId: 'meta' }] },
  ],
});
