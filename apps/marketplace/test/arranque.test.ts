// Spec 003 · T5 · Arranque real del marketplace con `next start` (CA-11).
// El beforeAll compila con `next build` usando un API_URL_INTERNA inventado y reconocible,
// para comprobar después que ese valor del servidor no llega a `.next/static`.
import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { beforeAll, describe, expect, it } from 'vitest';
import { compilar, ejecutar, puertoLibre } from './proceso.js';

const RAIZ = fileURLToPath(new URL('..', import.meta.url));
const NEXT = join(RAIZ, 'node_modules/next/dist/bin/next');

// Valor inventado: no existe ese host.
const URL_INTERNA_BUILD = 'http://api-interna-inventada.invalid:4999/api';
const MARCA = 'api-interna-inventada';

function archivos(dir: string): string[] {
  return readdirSync(dir, { withFileTypes: true }).flatMap((e) =>
    e.isDirectory() ? archivos(join(dir, e.name)) : [join(dir, e.name)],
  );
}

beforeAll(() => {
  compilar([NEXT, 'build'], RAIZ, {
    NEXT_TELEMETRY_DISABLED: '1',
    NODE_ENV: 'production',
    API_URL_INTERNA: URL_INTERNA_BUILD,
  });
}, 600_000);

describe('marketplace · config al arrancar (CA-11)', () => {
  it('next start con API_URL_INTERNA=no-es-url sale con código ≠ 0, con config.invalida y sin el valor', async () => {
    const puerto = await puertoLibre();
    const r = await ejecutar([NEXT, 'start', '-p', String(puerto)], {
      env: { NEXT_TELEMETRY_DISABLED: '1', NODE_ENV: 'production', API_URL_INTERNA: 'no-es-url' },
      cwd: RAIZ,
      limiteMs: 20_000,
    });

    // Si sigue vivo al límite se mata con SIGKILL y el código queda en null: eso también es fallo.
    expect(r.codigo, `debía salir sola con código ≠ 0; salida:\n${r.salida}`).not.toBeNull();
    expect(r.codigo).not.toBe(0);
    expect(r.salida).toContain('config.invalida');
    expect(r.salida).not.toContain('no-es-url');
  }, 60_000);

  it('.next/static no contiene el valor de API_URL_INTERNA', () => {
    const conMarca = archivos(join(RAIZ, '.next/static')).filter((f) => readFileSync(f).includes(MARCA));
    expect(conMarca).toEqual([]);
  });
});
