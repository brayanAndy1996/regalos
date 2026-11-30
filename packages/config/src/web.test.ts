// Spec 003 · T2: config web (CA-11). Datos inventados (Ley 29733).
import { inspect } from 'node:util';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { ErrorConfig as ErrorConfigServidor } from './cargar.js';
import { cargarConfigWeb, ErrorConfig, esquemaWeb, validarConfigWebAlArrancar, type ProcesoWeb } from './web.js';

// `@regalos/config/web` no carga pino ni los esquemas de servidor (P6): si los importara, el import fallaría.
vi.mock('pino', () => {
  throw new Error('@regalos/config/web importó pino');
});
vi.mock('./esquemas.js', () => {
  throw new Error('@regalos/config/web importó los esquemas de servidor');
});

const URL_DEFECTO = 'http://localhost:3000/api';

class SalidaFalsa extends Error {
  constructor(readonly codigo: number) {
    super(`exit(${codigo})`);
  }
}

function procesoFalso(): ProcesoWeb & { codigos: number[] } {
  const codigos: number[] = [];
  return {
    codigos,
    exit(codigo: number): never {
      codigos.push(codigo);
      throw new SalidaFalsa(codigo);
    },
  };
}

function errorDe(fn: () => unknown): ErrorConfig {
  try {
    fn();
  } catch (e) {
    expect(e).toBeInstanceOf(ErrorConfig);
    return e as ErrorConfig;
  }
  throw new Error('se esperaba ErrorConfig y no se lanzó nada');
}

/** Captura lo que se escribe en stderr mientras corre `fn`. */
function conStderr(fn: () => void): string {
  const espia = vi.spyOn(process.stderr, 'write').mockImplementation(() => true);
  try {
    fn();
    return espia.mock.calls.map((llamada) => String(llamada[0])).join('');
  } finally {
    espia.mockRestore();
  }
}

afterEach(() => {
  vi.unstubAllEnvs();
  vi.restoreAllMocks();
});

describe('cargarConfigWeb', () => {
  it('sin variables (desarrollo): API interna en http://localhost:3000/api (CA-3)', () => {
    expect(cargarConfigWeb({})).toEqual({ entorno: 'desarrollo', apiUrlInterna: URL_DEFECTO });
  });

  it('ENTORNO=prueba usa el mismo defecto', () => {
    expect(cargarConfigWeb({ ENTORNO: 'prueba' })).toEqual({ entorno: 'prueba', apiUrlInterna: URL_DEFECTO });
  });

  it.each(['https://api.inventada.pe/api', 'http://api:3000/api'])('acepta API_URL_INTERNA=%s', (url) => {
    expect(cargarConfigWeb({ ENTORNO: 'produccion', API_URL_INTERNA: url })).toEqual({
      entorno: 'produccion',
      apiUrlInterna: url,
    });
  });

  it('produccion sin API_URL_INTERNA falla con ["API_URL_INTERNA"]', () => {
    expect(errorDe(() => cargarConfigWeb({ ENTORNO: 'produccion' })).variables).toEqual(['API_URL_INTERNA']);
  });

  it('NEXT_PUBLIC_API_URL_INTERNA no reemplaza a API_URL_INTERNA', () => {
    const e = errorDe(() =>
      cargarConfigWeb({ ENTORNO: 'produccion', NEXT_PUBLIC_API_URL_INTERNA: 'https://api.inventada.pe/api' }),
    );
    expect(e.variables).toEqual(['API_URL_INTERNA']);
  });

  it.each(['no-es-url', 'ftp://archivos.inventados.pe/api', 'postgres://u:p@localhost:5432/x'])(
    'rechaza API_URL_INTERNA=%s sin mostrar el valor',
    (url) => {
      const e = errorDe(() => cargarConfigWeb({ API_URL_INTERNA: url }));
      expect(e.variables).toEqual(['API_URL_INTERNA']);
      expect(e.message).toBe('config.invalida: API_URL_INTERNA');
      expect('cause' in e).toBe(false);
      expect(inspect(e, { depth: null, showHidden: true })).not.toContain(url);
    },
  );

  it('ENTORNO inválido y URL inválida: ["API_URL_INTERNA","ENTORNO"]', () => {
    const e = errorDe(() => cargarConfigWeb({ ENTORNO: 'staging', API_URL_INTERNA: 'no-es-url' }));
    expect(e.variables).toEqual(['API_URL_INTERNA', 'ENTORNO']);
  });

  it('congelada y sin claves NEXT_PUBLIC_*', () => {
    const config = cargarConfigWeb({ NEXT_PUBLIC_ALGO_INVENTADO: 'x' });
    expect(Object.isFrozen(config)).toBe(true);
    expect(Object.keys(config).sort()).toEqual(['apiUrlInterna', 'entorno']);
  });

  it('por defecto lee process.env', () => {
    vi.stubEnv('ENTORNO', 'produccion');
    vi.stubEnv('API_URL_INTERNA', 'http://api:3000/api');
    expect(cargarConfigWeb()).toEqual({ entorno: 'produccion', apiUrlInterna: 'http://api:3000/api' });
  });

  it('esquemaWeb es el que usa cargarConfigWeb', () => {
    expect(esquemaWeb.parse({})).toEqual({ entorno: 'desarrollo', apiUrlInterna: URL_DEFECTO });
  });

  it('ErrorConfig de /web es la misma clase que la del servidor', () => {
    expect(ErrorConfig).toBe(ErrorConfigServidor);
  });
});

describe('validarConfigWebAlArrancar', () => {
  it.each(['panel', 'marketplace'] as const)('%s con config válida: no escribe ni sale', (servicio) => {
    vi.stubEnv('NEXT_RUNTIME', 'nodejs');
    vi.stubEnv('ENTORNO', undefined);
    vi.stubEnv('API_URL_INTERNA', undefined);
    const proceso = procesoFalso();
    const stderr = conStderr(() => validarConfigWebAlArrancar(servicio, proceso));
    expect(stderr).toBe('');
    expect(proceso.codigos).toEqual([]);
  });

  it.each(['panel', 'marketplace'] as const)(
    '%s con API_URL_INTERNA=no-es-url: una línea JSON en stderr y exit(1) (CA-11)',
    (servicio) => {
      vi.stubEnv('NEXT_RUNTIME', 'nodejs');
      vi.stubEnv('ENTORNO', 'produccion');
      vi.stubEnv('API_URL_INTERNA', 'no-es-url');
      const proceso = procesoFalso();
      const stderr = conStderr(() => {
        expect(() => validarConfigWebAlArrancar(servicio, proceso)).toThrow(SalidaFalsa);
      });
      expect(proceso.codigos).toEqual([1]);
      expect(stderr).not.toContain('no-es-url');
      expect(stderr.endsWith('\n')).toBe(true);
      const lineas = stderr.split('\n').filter((l) => l !== '');
      expect(lineas).toHaveLength(1);
      expect(JSON.parse(lineas[0] ?? '')).toEqual({
        nivel: 'error',
        servicio,
        evento: 'config.invalida',
        variables: ['API_URL_INTERNA'],
      });
    },
  );

  it('fuera del runtime nodejs (edge) no valida ni sale', () => {
    vi.stubEnv('NEXT_RUNTIME', 'edge');
    vi.stubEnv('ENTORNO', 'produccion');
    vi.stubEnv('API_URL_INTERNA', 'no-es-url');
    const proceso = procesoFalso();
    const stderr = conStderr(() => validarConfigWebAlArrancar('panel', proceso));
    expect(stderr).toBe('');
    expect(proceso.codigos).toEqual([]);
  });
});

describe('@regalos/config/web en el navegador', () => {
  it('evaluar el módulo con `window` definido lanza', async () => {
    const global = globalThis as unknown as Record<string, unknown>;
    global.window = {};
    try {
      vi.resetModules();
      await expect(import('./web.js')).rejects.toThrow();
    } finally {
      delete global.window;
      vi.resetModules();
    }
  });
});

// Spec 003 · T17: CA-11a (H-19). `window` aparece después de importar el módulo (el import de arriba
// ya lo evaluó sin `window`): la guarda debe estar también en cada función, antes de mirar
// `NEXT_RUNTIME` y de leer la config. Datos inventados (Ley 29733).
describe('CA-11a: `window` definido después de importar', () => {
  const URL_INTERNA_VALIDA = 'http://api-interna-inventada.pe:3000/api';
  const URL_INTERNA_INVALIDA = 'no-es-url-inventada';
  const RUNTIMES = [
    ['nodejs', 'nodejs'],
    ['edge', 'edge'],
    ['sin NEXT_RUNTIME', undefined],
  ] as const;
  const CASOS = RUNTIMES.flatMap(([nombre, runtime]) =>
    [URL_INTERNA_VALIDA, URL_INTERNA_INVALIDA].map((url) => ({ nombre, runtime, url })),
  );

  const global = globalThis as unknown as Record<string, unknown>;

  afterEach(() => {
    delete global.window;
  });

  /** Corre `fn` con `window` definido y devuelve lo lanzado junto con lo escrito en stdout y stderr. */
  function conWindow(fn: () => unknown): { lanzado: unknown; lanzo: boolean; salida: string } {
    const escrito: string[] = [];
    const guardar = (trozo: unknown): boolean => {
      escrito.push(String(trozo));
      return true;
    };
    const espiaStdout = vi.spyOn(process.stdout, 'write').mockImplementation(guardar);
    const espiaStderr = vi.spyOn(process.stderr, 'write').mockImplementation(guardar);
    global.window = {};
    try {
      fn();
      return { lanzado: undefined, lanzo: false, salida: escrito.join('') };
    } catch (e) {
      return { lanzado: e, lanzo: true, salida: escrito.join('') };
    } finally {
      delete global.window;
      espiaStdout.mockRestore();
      espiaStderr.mockRestore();
    }
  }

  function esperarGuarda(resultado: ReturnType<typeof conWindow>, url: string): void {
    expect(resultado.lanzo, 'con `window` definido debía lanzar').toBe(true);
    expect(resultado.lanzado).toBeInstanceOf(Error);
    // La guarda va primero: no es el error de validación ni el de `exit`.
    expect(resultado.lanzado).not.toBeInstanceOf(ErrorConfig);
    expect(resultado.lanzado).not.toBeInstanceOf(SalidaFalsa);
    const e = resultado.lanzado as Error;
    expect(e.message).not.toContain(url);
    expect(inspect(e, { depth: null, showHidden: true })).not.toContain(url);
    expect(resultado.salida).toBe('');
  }

  it.each(CASOS)('cargarConfigWeb(fuente) lanza ($nombre, API_URL_INTERNA=$url)', ({ runtime, url }) => {
    vi.stubEnv('NEXT_RUNTIME', runtime);
    const resultado = conWindow(() => cargarConfigWeb({ ENTORNO: 'produccion', API_URL_INTERNA: url }));
    esperarGuarda(resultado, url);
  });

  it.each(CASOS)('cargarConfigWeb() con process.env lanza ($nombre, API_URL_INTERNA=$url)', ({ runtime, url }) => {
    vi.stubEnv('NEXT_RUNTIME', runtime);
    vi.stubEnv('ENTORNO', 'produccion');
    vi.stubEnv('API_URL_INTERNA', url);
    const resultado = conWindow(() => cargarConfigWeb());
    esperarGuarda(resultado, url);
  });

  it.each(CASOS.flatMap((caso) => (['panel', 'marketplace'] as const).map((servicio) => ({ ...caso, servicio }))))(
    'validarConfigWebAlArrancar($servicio) lanza sin escribir ni salir ($nombre, API_URL_INTERNA=$url)',
    ({ runtime, url, servicio }) => {
      vi.stubEnv('NEXT_RUNTIME', runtime);
      vi.stubEnv('ENTORNO', 'produccion');
      vi.stubEnv('API_URL_INTERNA', url);
      const proceso = procesoFalso();
      const resultado = conWindow(() => validarConfigWebAlArrancar(servicio, proceso));
      expect(proceso.codigos, 'no debía llamar a exit').toEqual([]);
      esperarGuarda(resultado, url);
    },
  );

  it('sin `window` las mismas llamadas vuelven a funcionar (la guarda no deja estado)', () => {
    conWindow(() => cargarConfigWeb({}));
    expect(cargarConfigWeb({})).toEqual({ entorno: 'desarrollo', apiUrlInterna: URL_DEFECTO });
  });
});
