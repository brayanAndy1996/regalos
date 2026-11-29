import regla from '../eslint-plugin-regalos/reglas/sin-process-env.mjs';
import { nuevoProbador } from './ayuda-eslint.mjs';

nuevoProbador().run('sin-process-env', regla, {
  valid: [
    { code: "import { config } from '@regalos/config'; const url = config.DATABASE_URL;", filename: 'apps/api/src/x.ts' },
    { code: 'const url = process.env.DATABASE_URL;', filename: 'packages/config/src/entorno.ts' },
    { code: 'const p = process.cwd();', filename: 'apps/api/src/x.ts' },
  ],
  invalid: [
    { code: 'const url = process.env.DATABASE_URL;', filename: 'apps/api/src/x.ts', errors: [{ messageId: 'env' }] },
    { code: "const { A } = process.env;", filename: 'packages/aplicacion/src/x.ts', errors: [{ messageId: 'env' }] },
  ],
});
