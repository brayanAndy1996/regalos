// Configuración ESLint compartida del monorepo (flat config, ESLint 10 + typescript-eslint 8).
import tseslint from 'typescript-eslint';
import regalos from './eslint-plugin-regalos/index.mjs';

const TS = ['**/*.{ts,tsx,mts,cts}'];
const CODIGO = ['**/*.{ts,tsx,mts,cts,js,mjs,cjs}'];

// Spec 004 · Carpetas donde se importa `enPlataforma`: la capa de plataforma y las pruebas contra Postgres real.
// `packages/db` ya está autorizado por la regla; `tests/aislamiento` es el paquete de CO-09 y de los roles.
export const carpetasEnPlataforma = [
  'packages/aplicacion/src/plataforma',
  'packages/aplicacion/test',
  'apps/api/test',
  'apps/worker/test',
  'tests/aislamiento',
];

export const ignorados = [
  '**/dist/**',
  '**/.next/**',
  '**/node_modules/**',
  '**/.turbo/**',
  '**/coverage/**',
  '**/.stryker-tmp/**',
  '**/next-env.d.ts',
  // Spec 005 · T12c: resultados de Playwright (generados, no código).
  'tests/e2e/test-results/**',
  'tests/e2e/playwright-report/**',
  // Ejemplos que violan reglas a propósito (CA-5): solo los lee la prueba.
  'packages/config/semgrep/ejemplos/**',
];

export default tseslint.config(
  { ignores: ignorados },
  ...tseslint.configs.recommended.map((c) => ({ ...c, files: TS })),
  {
    files: CODIGO,
    plugins: { regalos },
    rules: {
      'regalos/dinero-sin-flotantes': 'error',
      'regalos/aislamiento-db': ['error', { carpetasEnPlataforma }],
      'regalos/whatsapp-envoltorio': 'error',
      'regalos/sin-process-env': 'error',
      'regalos/zona-horaria': 'error',
      // ADR 0016: sin secretos ni datos personales en logs; el logger único (pino) reemplaza a console.
      'no-console': 'error',
    },
  },
  {
    // Contrato: los clientes solo hablan con la API tipada, nunca con la base ni con la lógica.
    files: ['apps/panel/**', 'apps/marketplace/**', 'apps/repartidor/**'],
    rules: {
      'no-restricted-imports': [
        'error',
        {
          patterns: [
            {
              regex: '^@regalos/(db|aplicacion|dominio|integraciones)(/|$)',
              message: 'Los clientes no importan db, aplicacion, dominio ni integraciones: usan el cliente tipado del contrato.',
            },
            {
              // P6: la raíz trae pino y las variables de servidor; los clientes usan solo la subruta /web.
              regex: '^@regalos/config(/(?!web$).*)?$',
              message: 'Los clientes importan solo @regalos/config/web: la raíz trae pino y las variables de servidor.',
            },
          ],
        },
      ],
    },
  },
  {
    // Las pruebas de las reglas contienen código que viola reglas, como texto; los archivos .mjs de configuración corren en Node.
    // Herramientas y configuración (no son código de aplicación): pueden leer el entorno y escribir en consola.
    files: ['**/*.config.{js,mjs,cjs,ts}', '.claude/**', 'packages/config/eslint-*.mjs', 'packages/config/bin/**', 'packages/config/eslint-plugin-regalos/**', 'packages/config/test/**'],
    rules: { 'no-console': 'off', 'regalos/sin-process-env': 'off' },
  },
);
