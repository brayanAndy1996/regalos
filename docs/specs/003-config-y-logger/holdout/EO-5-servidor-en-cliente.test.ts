// EO-5 · Valor del servidor en `.next/static` o en una variable `NEXT_PUBLIC_*`.
import { existsSync, readdirSync, readFileSync, statSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { afterEach, beforeAll, describe, expect, it } from 'vitest';
import { cargarConfigWeb, ErrorConfig, validarConfigWebAlArrancar } from '../../../../packages/config/src/web.js';
import { CLAVE, DIST_CONFIG, RAIZ, correr, type ResultadoProceso } from './ayuda.js';

const URL_INTERNA = 'http://interno-INVENTADO-7f3a.local:4000/api';
const URL_BASE = `postgres://u:${CLAVE}@db-INVENTADA-7f3a:5432/x`;
const MARCAS_SERVIDOR = ['interno-INVENTADO-7f3a', 'db-INVENTADA-7f3a', CLAVE, 'regalos_dev', 'API_URL_INTERNA', 'DATABASE_URL'];

function archivos(dir: string): string[] {
  return readdirSync(dir).flatMap((n) => {
    const p = join(dir, n);
    return statSync(p).isDirectory() ? archivos(p) : [p];
  });
}

/** Sigue los `import`/`export ... from` relativos desde un archivo de `dist` y devuelve el grafo con su código. */
function grafo(entrada: string, visto = new Map<string, string>()): Map<string, string> {
  if (visto.has(entrada)) return visto;
  const codigo = readFileSync(entrada, 'utf8');
  visto.set(entrada, codigo);
  const especificadores = [...codigo.matchAll(/(?:import|export)\s[^'"]*?from\s*['"]([^'"]+)['"]|import\s*\(?\s*['"]([^'"]+)['"]/g)]
    .map((m) => m[1] ?? m[2])
    .filter((s): s is string => s !== undefined);
  for (const s of especificadores) {
    if (s.startsWith('.')) grafo(resolve(dirname(entrada), s), visto);
    else visto.set(`externo:${s}`, '');
  }
  return visto;
}

describe('EO-5 · valor del servidor en el cliente', () => {
  it('cargarConfigWeb no acepta NEXT_PUBLIC_API_URL_INTERNA como sustituto en producción', () => {
    let e: unknown;
    try {
      cargarConfigWeb({ ENTORNO: 'produccion', NEXT_PUBLIC_API_URL_INTERNA: URL_INTERNA });
    } catch (x) {
      e = x;
    }
    expect(e).toBeInstanceOf(ErrorConfig);
    expect((e as ErrorConfig).variables).toEqual(['API_URL_INTERNA']);
  });

  it('cargarConfigWeb devuelve solo entorno y apiUrlInterna, aunque la fuente traiga variables del servidor', () => {
    const c = cargarConfigWeb({
      ENTORNO: 'produccion',
      API_URL_INTERNA: URL_INTERNA,
      DATABASE_URL: URL_BASE,
      PORT: '3000',
      NEXT_PUBLIC_API_URL_INTERNA: 'http://otro-INVENTADO.local/api',
    });
    expect(Object.keys(c).sort()).toEqual(['apiUrlInterna', 'entorno']);
    expect(c.apiUrlInterna).toBe(URL_INTERNA);
    expect(JSON.stringify(c)).not.toContain(CLAVE);
    expect(Object.isFrozen(c)).toBe(true);
  });

  describe('con window definido', () => {
    const global = globalThis as Record<string, unknown>;
    afterEach(() => {
      delete global.window;
    });
    it('validarConfigWebAlArrancar lanza y no sale del proceso', () => {
      global.window = {};
      const salidas: number[] = [];
      expect(() =>
        validarConfigWebAlArrancar('panel', {
          exit(codigo: number): never {
            salidas.push(codigo);
            throw new Error('no debía salir');
          },
        }),
      ).toThrow();
      expect(salidas).toEqual([]);
    });
  });

  it('@regalos/config/web (dist) no arrastra pino, esquemas de servidor, DATABASE_URL ni NEXT_PUBLIC_*', () => {
    const g = grafo(join(DIST_CONFIG, 'web.js'));
    const externos = [...g.keys()].filter((k) => k.startsWith('externo:'));
    expect(externos.some((k) => /pino/.test(k))).toBe(false);
    const codigo = [...g.values()].join('\n');
    for (const m of ['DATABASE_URL', 'regalos_dev', 'NEXT_PUBLIC_', 'esquemaApi', 'esquemaWorker', 'esquemaMigraciones']) {
      expect(codigo, `el grafo de /web contiene «${m}»`).not.toContain(m);
    }
  });

  for (const app of ['panel', 'marketplace']) {
    describe(`next build de ${app}`, () => {
      const dirApp = join(RAIZ, 'apps', app);
      let r: ResultadoProceso;
      beforeAll(() => {
        r = correr(
          ['pnpm', 'build'],
          {
            ENTORNO: 'produccion',
            API_URL_INTERNA: URL_INTERNA,
            DATABASE_URL: URL_BASE,
            NEXT_TELEMETRY_DISABLED: '1',
          },
          600_000,
          dirApp,
        );
      });

      it('compila y .next/static no contiene valores ni nombres de variables del servidor', () => {
        expect(r.codigo, r.salida.slice(-2000)).toBe(0);
        const estaticos = join(dirApp, '.next/static');
        expect(existsSync(estaticos)).toBe(true);
        for (const f of archivos(estaticos)) {
          const contenido = readFileSync(f, 'latin1');
          for (const m of MARCAS_SERVIDOR) expect(contenido, `${f} contiene «${m}»`).not.toContain(m);
        }
        expect(r.salida).not.toContain(CLAVE);
      });
    });
  }
});
