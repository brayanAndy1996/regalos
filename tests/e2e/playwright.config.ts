// Spec 005 · T8 · Playwright en Chromium contra el panel de `pnpm dev:docker` (http://localhost:3001).
// Las pruebas `*.spec.ts` van por `pnpm --filter @regalos/tests-e2e test:e2e`; `pnpm test` (vitest) no las toca.
import { defineConfig, devices } from '@playwright/test';

export default defineConfig({
  testDir: '.',
  testMatch: '*.spec.ts',
  fullyParallel: false,
  workers: 1,
  reporter: 'list',
  timeout: 60_000,
  use: { baseURL: 'http://localhost:3001' },
  projects: [{ name: 'chromium', use: { ...devices['Desktop Chrome'] } }],
});
