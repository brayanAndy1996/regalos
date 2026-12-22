import { defineConfig } from 'vitest/config';

declare module 'vitest' {
  interface ProvidedContext {
    /** Zona horaria pedida para el proceso; la prueba la lee con `inject('zona')`. */
    zona: string;
  }
}

// `pnpm test`: todas las pruebas en dos zonas horarias (spec 006, CA-21).
// Hace falta `forks`: con `threads`, `TZ` no cambia la zona del proceso.
const enZona = (zona: string) => ({
  test: {
    name: zona,
    include: ['test/**/*.test.ts'],
    env: { TZ: zona },
    provide: { zona },
    pool: 'forks' as const,
  },
});

export default defineConfig({
  test: { projects: [enZona('UTC'), enZona('Asia/Tokyo')] },
});
