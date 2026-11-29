import regla from '../eslint-plugin-regalos/reglas/zona-horaria.mjs';
import { nuevoProbador } from './ayuda-eslint.mjs';

nuevoProbador().run('zona-horaria', regla, {
  valid: [
    // Corregido: la hora llega por el puerto Reloj.
    { code: 'const ahora = reloj.ahora();', filename: 'packages/aplicacion/src/x.ts' },
    { code: 'const d = new Date(iso); const h = d.getUTCHours();', filename: 'packages/aplicacion/src/x.ts' },
    { code: 'const ahora = new Date(); const t = Date.now();', filename: 'packages/dominio/src/tiempo/reloj.ts' },
    { code: 'const h = d.getHours(); const s = d.toLocaleString("es-PE", { timeZone: "America/Lima" });', filename: 'packages/dominio/src/tiempo/lima.ts' },
  ],
  invalid: [
    { code: 'const ahora = new Date();', filename: 'packages/aplicacion/src/x.ts', errors: [{ messageId: 'ahora' }] },
    { code: 'const t = Date.now();', filename: 'apps/api/src/x.ts', errors: [{ messageId: 'ahora' }] },
    { code: 'const h = fecha.getHours();', filename: 'packages/dominio/src/promociones/vigencia.ts', errors: [{ messageId: 'local' }] },
    { code: 'const s = fecha.toLocaleDateString("es-PE");', filename: 'apps/panel/src/x.ts', errors: [{ messageId: 'local' }] },
    { code: 'const dia = fecha.getDay();', filename: 'packages/aplicacion/src/x.ts', errors: [{ messageId: 'local' }] },
  ],
});
