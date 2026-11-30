// Spec 003 · T2: config de servidor (CA-1, CA-2, CA-4). Datos inventados (Ley 29733).
import { inspect } from 'node:util';
import { afterEach, describe, expect, it, vi } from 'vitest';
import type { z } from 'zod';
import { cargarConfig, cargarConfigOSalir, ErrorConfig, type ProcesoSalida } from './cargar.js';
import { esquemaApi, esquemaMigraciones, esquemaWorker } from './esquemas.js';
import { crearLogger, type Logger } from './log/logger.js';

// Defectos locales por usuario (ADR 0019; spec 004 T3): cada servicio se conecta con su propio usuario.
const URL_APP = 'postgres://regalos_app:regalos_app_dev@localhost:5432/regalos';
const URL_COLA = 'postgres://regalos_cola:regalos_cola_dev@localhost:5432/regalos';
const URL_MIGRADOR = 'postgres://regalos_migrador:regalos_migrador_dev@localhost:5432/regalos';
const URL_ADMIN = 'postgres://regalos:regalos_dev@localhost:5432/regalos';
const CLAVE = 'clave-INVENTADA-123';
const URL_CON_CLAVE_Y_PUERTO_MALO = `postgres://u:${CLAVE}@localhost:99999/x`;
const URL_INVENTADA = 'postgres://usuario_inventado:otra-clave-INVENTADA@db-inventada:5433/regalos_inventada';
const URL_COLA_INVENTADA = 'postgres://cola_inventada:clave-cola-INVENTADA@db-inventada:5433/regalos_inventada';
const PANEL_LOCAL = 'http://localhost:3001';
const PANEL_INVENTADO = 'https://panel.inventada.example';

// `urlDefecto`: la `baseDatosUrl` local de cada servicio; `obligatorias`: variables que faltan en producción.
const ESQUEMAS: ReadonlyArray<
  readonly [string, z.ZodType<{ entorno: string; baseDatosUrl: string }, unknown>, string, readonly string[]]
> = [
  ['api', esquemaApi, URL_APP, ['DATABASE_URL', 'PANEL_URL']],
  ['worker', esquemaWorker, URL_APP, ['DATABASE_URL', 'DATABASE_URL_COLA']],
  ['migraciones', esquemaMigraciones, URL_MIGRADOR, ['DATABASE_URL', 'DATABASE_URL_COLA']],
];

class SalidaFalsa extends Error {
  constructor(readonly codigo: number) {
    super(`exit(${codigo})`);
  }
}

function procesoFalso(registro: string[] = []): ProcesoSalida & { codigos: number[] } {
  const codigos: number[] = [];
  return {
    codigos,
    exit(codigo: number): never {
      codigos.push(codigo);
      registro.push(`exit(${codigo})`);
      throw new SalidaFalsa(codigo);
    },
  };
}

interface Llamada {
  nivel: 'debug' | 'info' | 'warn' | 'error';
  evento: string;
  campos?: Record<string, unknown>;
}

function loggerFalso(registro: string[] = []): Logger & { llamadas: Llamada[] } {
  const llamadas: Llamada[] = [];
  const anotar =
    (nivel: Llamada['nivel']) =>
    (evento: string, campos?: Record<string, unknown>): void => {
      llamadas.push({ nivel, evento, campos });
      registro.push(`${nivel}:${evento}`);
    };
  return { llamadas, debug: anotar('debug'), info: anotar('info'), warn: anotar('warn'), error: anotar('error') };
}

/** Ejecuta `fn` y devuelve el `ErrorConfig` que lanza (falla si lanza otra cosa o nada). */
function errorDe(fn: () => unknown): ErrorConfig {
  try {
    fn();
  } catch (e) {
    expect(e).toBeInstanceOf(ErrorConfig);
    return e as ErrorConfig;
  }
  throw new Error('se esperaba ErrorConfig y no se lanzó nada');
}

afterEach(() => {
  vi.unstubAllEnvs();
});

describe('cargarConfig · defectos por ENTORNO', () => {
  it('sin variables (desarrollo): api en 3000 y base local (CA-3)', () => {
    expect(cargarConfig(esquemaApi, {})).toEqual({
      entorno: 'desarrollo',
      baseDatosUrl: URL_APP,
      puerto: 3000,
      panelUrl: PANEL_LOCAL,
      proxyConfiable: [],
    });
  });

  it('ENTORNO=prueba usa los mismos defectos locales', () => {
    expect(cargarConfig(esquemaApi, { ENTORNO: 'prueba' })).toEqual({
      entorno: 'prueba',
      baseDatosUrl: URL_APP,
      puerto: 3000,
      panelUrl: PANEL_LOCAL,
      proxyConfiable: [],
    });
  });

  it('worker: { entorno, baseDatosUrl, colaUrl } con regalos_app y regalos_cola (PORT se ignora)', () => {
    expect(cargarConfig(esquemaWorker, { PORT: 'abc' })).toEqual({
      entorno: 'desarrollo',
      baseDatosUrl: URL_APP,
      colaUrl: URL_COLA,
    });
  });

  it('migraciones: { entorno, baseDatosUrl, colaUrl } con regalos_migrador y regalos_cola (PORT se ignora)', () => {
    expect(cargarConfig(esquemaMigraciones, { PORT: 'abc' })).toEqual({
      entorno: 'desarrollo',
      baseDatosUrl: URL_MIGRADOR,
      colaUrl: URL_COLA,
    });
  });

  it('los defectos locales no usan el superusuario regalos salvo en pruebas (admin)', () => {
    for (const [, esquema] of ESQUEMAS) {
      const config = cargarConfig(esquema, {}) as { baseDatosUrl: string; colaUrl?: string };
      expect(config.baseDatosUrl).not.toBe(URL_ADMIN);
      expect(config.colaUrl).not.toBe(URL_ADMIN);
    }
  });

  it('las variables dadas reemplazan a los defectos y las ajenas se ignoran', () => {
    const config = cargarConfig(esquemaApi, {
      ENTORNO: 'desarrollo',
      DATABASE_URL: URL_INVENTADA,
      PORT: '4100',
      PANEL_URL: PANEL_INVENTADO,
      API_PROXY_CONFIABLE: '10.0.0.1',
      OTRA_VARIABLE_INVENTADA: 'x',
    });
    expect(config).toEqual({
      entorno: 'desarrollo',
      baseDatosUrl: URL_INVENTADA,
      puerto: 4100,
      panelUrl: PANEL_INVENTADO,
      proxyConfiable: ['10.0.0.1'],
    });
  });

  it('produccion con DATABASE_URL y sin PORT: puerto 3000 (defecto en todo entorno)', () => {
    expect(
      cargarConfig(esquemaApi, { ENTORNO: 'produccion', DATABASE_URL: URL_INVENTADA, PANEL_URL: PANEL_INVENTADO }),
    ).toEqual({
      entorno: 'produccion',
      baseDatosUrl: URL_INVENTADA,
      puerto: 3000,
      panelUrl: PANEL_INVENTADO,
      proxyConfiable: [],
    });
  });

  it.each(ESQUEMAS)('%s: produccion sin ninguna URL falla con sus variables obligatorias (CA-1)', (_n, esquema, _u, obligatorias) => {
    const e = errorDe(() => cargarConfig(esquema, { ENTORNO: 'produccion' }));
    expect(e.variables).toEqual(obligatorias);
  });

  it.each([
    ['worker', esquemaWorker],
    ['migraciones', esquemaMigraciones],
  ] as const)('%s: produccion con DATABASE_URL y sin DATABASE_URL_COLA falla con ["DATABASE_URL_COLA"]', (_n, esquema) => {
    const e = errorDe(() => cargarConfig(esquema, { ENTORNO: 'produccion', DATABASE_URL: URL_INVENTADA }));
    expect(e.variables).toEqual(['DATABASE_URL_COLA']);
  });

  it.each([
    ['worker', esquemaWorker],
    ['migraciones', esquemaMigraciones],
  ] as const)('%s: produccion con ambas URLs las devuelve tal cual', (_n, esquema) => {
    expect(
      cargarConfig(esquema, { ENTORNO: 'produccion', DATABASE_URL: URL_INVENTADA, DATABASE_URL_COLA: URL_COLA_INVENTADA }),
    ).toEqual({ entorno: 'produccion', baseDatosUrl: URL_INVENTADA, colaUrl: URL_COLA_INVENTADA });
  });

  it.each([
    ['worker', esquemaWorker],
    ['migraciones', esquemaMigraciones],
  ] as const)('%s: DATABASE_URL_COLA inválida falla con ["DATABASE_URL_COLA"]', (_n, esquema) => {
    const e = errorDe(() => cargarConfig(esquema, { DATABASE_URL_COLA: 'mysql://u:p@localhost:3306/x' }));
    expect(e.variables).toEqual(['DATABASE_URL_COLA']);
  });

  it('api ignora DATABASE_URL_COLA (no la declara)', () => {
    expect(cargarConfig(esquemaApi, { DATABASE_URL_COLA: 'no-es-url' })).toEqual({
      entorno: 'desarrollo',
      baseDatosUrl: URL_APP,
      puerto: 3000,
      panelUrl: PANEL_LOCAL,
      proxyConfiable: [],
    });
  });

  it.each(['staging', 'Produccion', 'production', 'dev'])('ENTORNO=%s no es válido', (entorno) => {
    const e = errorDe(() => cargarConfig(esquemaApi, { ENTORNO: entorno, DATABASE_URL: URL_INVENTADA }));
    expect(e.variables).toEqual(['ENTORNO']);
  });

  it('por defecto lee process.env', () => {
    vi.stubEnv('ENTORNO', 'prueba');
    vi.stubEnv('DATABASE_URL', URL_INVENTADA);
    vi.stubEnv('PORT', '4200');
    vi.stubEnv('PANEL_URL', PANEL_INVENTADO);
    vi.stubEnv('API_PROXY_CONFIABLE', '10.0.0.0/8');
    expect(cargarConfig(esquemaApi)).toEqual({
      entorno: 'prueba',
      baseDatosUrl: URL_INVENTADA,
      puerto: 4200,
      panelUrl: PANEL_INVENTADO,
      proxyConfiable: ['10.0.0.0/8'],
    });
  });
});

describe('cargarConfig · DATABASE_URL', () => {
  it.each(['postgres://u:p@localhost:5432/x', 'postgresql://u:p@db-inventada:6543/x'])('acepta %s', (url) => {
    expect(cargarConfig(esquemaWorker, { DATABASE_URL: url }).baseDatosUrl).toBe(url);
  });

  it.each([
    'no-es-url',
    'mysql://u:p@localhost:3306/x',
    'http://localhost:5432/x',
    'postgres://u:p@localhost:99999/x',
    'postgres://u:p@localhost:0/x',
  ])('rechaza %s', (url) => {
    const e = errorDe(() => cargarConfig(esquemaWorker, { DATABASE_URL: url }));
    expect(e.variables).toEqual(['DATABASE_URL']);
  });
});

describe('cargarConfig · PORT entero de 1 a 65535 (CA-4)', () => {
  it.each([
    ['1', 1],
    ['65535', 65535],
    ['3000', 3000],
  ])('acepta %s', (valor, esperado) => {
    expect(cargarConfig(esquemaApi, { PORT: valor }).puerto).toBe(esperado);
  });

  it.each(['0', '65536', '-1', '3000.5', 'abc', '99999'])('rechaza %s', (valor) => {
    const e = errorDe(() => cargarConfig(esquemaApi, { PORT: valor }));
    expect(e.variables).toEqual(['PORT']);
  });
});

describe('cargarConfig · congelada (CA-4)', () => {
  it.each(ESQUEMAS)('%s: Object.isFrozen y no admite cambios', (_n, esquema, urlDefecto) => {
    const config = cargarConfig(esquema, {});
    expect(Object.isFrozen(config)).toBe(true);
    expect(() => {
      (config as { baseDatosUrl: string }).baseDatosUrl = 'postgres://x:y@otro:5432/z';
    }).toThrow(TypeError);
    expect(config.baseDatosUrl).toBe(urlDefecto);
  });
});

describe('ErrorConfig · nombres, orden y nada de valores (CA-2)', () => {
  const fuenteCa2 = { DATABASE_URL: URL_CON_CLAVE_Y_PUERTO_MALO, PORT: 'abc' };

  it('variables en orden alfabético: ["DATABASE_URL","PORT"]', () => {
    expect(errorDe(() => cargarConfig(esquemaApi, fuenteCa2)).variables).toEqual(['DATABASE_URL', 'PORT']);
  });

  it('ordena sin importar el orden de la fuente y no repite nombres', () => {
    // PORT falla dos validaciones (no es entero y está fuera de rango); DATABASE_URL, protocolo y puerto.
    const e = errorDe(() =>
      cargarConfig(esquemaApi, { PORT: '-3.5', ENTORNO: 'staging', DATABASE_URL: 'mysql://u:p@localhost:99999/x' }),
    );
    expect(e.variables).toEqual(['DATABASE_URL', 'ENTORNO', 'PORT']);
  });

  it('message es "config.invalida: <nombres>"', () => {
    expect(errorDe(() => cargarConfig(esquemaApi, fuenteCa2)).message).toMatch(
      /^config\.invalida: DATABASE_URL,\s?PORT$/,
    );
  });

  it('no lleva cause ni el ZodError: solo message, name, stack y variables', () => {
    const e = errorDe(() => cargarConfig(esquemaApi, fuenteCa2));
    expect('cause' in e).toBe(false);
    for (const propiedad of Object.getOwnPropertyNames(e)) {
      expect(['message', 'name', 'stack', 'variables']).toContain(propiedad);
    }
  });

  it('ni la clave, ni la URL, ni el valor inválido aparecen al inspeccionar el error', () => {
    const e = errorDe(() => cargarConfig(esquemaApi, fuenteCa2));
    const texto = [inspect(e, { depth: null, showHidden: true }), JSON.stringify(e), String(e)].join('\n');
    expect(texto).not.toContain(CLAVE);
    expect(texto).not.toContain('postgres://');
    expect(texto).not.toContain('abc');
  });
});

describe('cargarConfigOSalir · salida con proceso falso', () => {
  it('config válida: la devuelve congelada, sin logs ni exit', () => {
    const log = loggerFalso();
    const proceso = procesoFalso();
    const config = cargarConfigOSalir(esquemaApi, log, proceso);
    expect(config.puerto).toBeTypeOf('number');
    expect(Object.isFrozen(config)).toBe(true);
    expect(log.llamadas).toEqual([]);
    expect(proceso.codigos).toEqual([]);
  });

  it('usa la fuente de process.env por defecto', () => {
    vi.stubEnv('ENTORNO', 'produccion');
    vi.stubEnv('DATABASE_URL', URL_INVENTADA);
    vi.stubEnv('PORT', '4300');
    vi.stubEnv('PANEL_URL', PANEL_INVENTADO);
    const config = cargarConfigOSalir(esquemaApi, loggerFalso(), procesoFalso());
    expect(config).toEqual({
      entorno: 'produccion',
      baseDatosUrl: URL_INVENTADA,
      puerto: 4300,
      panelUrl: PANEL_INVENTADO,
      proxyConfiable: [],
    });
  });

  it.each(ESQUEMAS)('%s: produccion sin URLs → un solo log.error y exit(1), en ese orden (CA-1)', (_n, esquema, _u, obligatorias) => {
    vi.stubEnv('ENTORNO', 'produccion');
    vi.stubEnv('DATABASE_URL', undefined);
    vi.stubEnv('DATABASE_URL_COLA', undefined);
    vi.stubEnv('PANEL_URL', undefined);
    const registro: string[] = [];
    const log = loggerFalso(registro);
    const proceso = procesoFalso(registro);
    expect(() => cargarConfigOSalir(esquema, log, proceso)).toThrow(SalidaFalsa);
    expect(log.llamadas).toEqual([{ nivel: 'error', evento: 'config.invalida', campos: { variables: obligatorias } }]);
    expect(proceso.codigos).toEqual([1]);
    expect(registro).toEqual(['error:config.invalida', 'exit(1)']);
  });

  it('CA-2: variables ordenadas y ningún valor de entrada llega al log', () => {
    vi.stubEnv('ENTORNO', 'produccion');
    vi.stubEnv('DATABASE_URL', URL_CON_CLAVE_Y_PUERTO_MALO);
    vi.stubEnv('PORT', 'abc');
    vi.stubEnv('PANEL_URL', 'https://panel.inventada.example/ruta-secreta');
    const log = loggerFalso();
    const proceso = procesoFalso();
    expect(() => cargarConfigOSalir(esquemaApi, log, proceso)).toThrow(SalidaFalsa);
    expect(log.llamadas).toEqual([
      { nivel: 'error', evento: 'config.invalida', campos: { variables: ['DATABASE_URL', 'PANEL_URL', 'PORT'] } },
    ]);
    const texto = inspect(log.llamadas, { depth: null });
    expect(texto).not.toContain(CLAVE);
    expect(texto).not.toContain('postgres://');
    expect(texto).not.toContain('abc');
    expect(texto).not.toContain('ruta-secreta');
    expect(proceso.codigos).toEqual([1]);
  });

  it('con el logger real: una sola línea JSON con config.invalida y ["DATABASE_URL"] (CA-1)', () => {
    vi.stubEnv('ENTORNO', 'produccion');
    vi.stubEnv('DATABASE_URL', undefined);
    vi.stubEnv('PANEL_URL', undefined);
    const escrito: string[] = [];
    const log = crearLogger({
      servicio: 'api',
      destino: { write: (linea: string) => void escrito.push(linea) },
      hora: () => '2026-11-29T15:00:00.000Z',
    });
    const proceso = procesoFalso();
    expect(() => cargarConfigOSalir(esquemaApi, log, proceso)).toThrow(SalidaFalsa);
    const lineas = escrito.join('').split('\n').filter((l) => l !== '');
    expect(lineas).toHaveLength(1);
    const linea = JSON.parse(lineas[0] ?? '') as Record<string, unknown>;
    expect(linea).toMatchObject({ servicio: 'api', evento: 'config.invalida', variables: ['DATABASE_URL', 'PANEL_URL'] });
    expect(proceso.codigos).toEqual([1]);
  });
});
