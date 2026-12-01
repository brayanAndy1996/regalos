// Spec 005 · T8 · `PANEL_URL` y `API_PROXY_CONFIABLE` en `esquemaApi` (plan, «Contratos: Variables»; CA-9, CA-12).
// Datos inventados (Ley 29733). Las pruebas pasan la fuente a mano: no leen `process.env`.
import { inspect } from 'node:util';
import { describe, expect, it } from 'vitest';
import { cargarConfig, ErrorConfig } from './cargar.js';
import { esquemaApi, esquemaMigraciones, esquemaWorker } from './esquemas.js';

const URL_APP = 'postgres://regalos_app:regalos_app_dev@localhost:5432/regalos';
const URL_INVENTADA = 'postgres://usuario_inventado:otra-clave-INVENTADA@db-inventada:5433/regalos_inventada';
const PANEL_LOCAL = 'http://localhost:3001';
const PANEL_INVENTADO = 'https://panel.inventada.example';

function errorDe(fn: () => unknown): ErrorConfig {
  try {
    fn();
  } catch (e) {
    if (e instanceof ErrorConfig) return e;
    throw e;
  }
  throw new Error('se esperaba ErrorConfig y no se lanzó nada');
}

const produccion = (extra: Record<string, string> = {}) => ({
  ENTORNO: 'produccion',
  DATABASE_URL: URL_INVENTADA,
  ...extra,
});

describe('esquemaApi · PANEL_URL', () => {
  it('en local el defecto es http://localhost:3001 (desarrollo y prueba)', () => {
    expect(cargarConfig(esquemaApi, {}).panelUrl).toBe(PANEL_LOCAL);
    expect(cargarConfig(esquemaApi, { ENTORNO: 'prueba' }).panelUrl).toBe(PANEL_LOCAL);
  });

  it('en producción es obligatoria: sin ella falla y nombra solo PANEL_URL', () => {
    const e = errorDe(() => cargarConfig(esquemaApi, produccion()));
    expect(e.variables).toEqual(['PANEL_URL']);
  });

  it('en producción sin ninguna variable nombra las dos, en orden alfabético', () => {
    expect(errorDe(() => cargarConfig(esquemaApi, { ENTORNO: 'produccion' })).variables).toEqual([
      'DATABASE_URL',
      'PANEL_URL',
    ]);
  });

  it.each([
    PANEL_INVENTADO,
    'http://localhost:3001',
    'https://panel.inventada.example:8443',
    'http://panel-interno.inventada.example:3001',
  ])('acepta el origen %s tal cual', (origen) => {
    expect(cargarConfig(esquemaApi, produccion({ PANEL_URL: origen })).panelUrl).toBe(origen);
  });

  it.each([
    ['con ruta', 'https://panel.inventada.example/panel'],
    ['con barra final', 'https://panel.inventada.example/'],
    ['con query', 'https://panel.inventada.example?x=1'],
    ['con fragmento', 'https://panel.inventada.example#inicio'],
    ['con credenciales', 'https://usuario:clave-INVENTADA@panel.inventada.example'],
    ['sin esquema', 'panel.inventada.example'],
    ['con otro esquema', 'ftp://panel.inventada.example'],
    ['javascript', 'javascript:alert(1)'],
    ['no es una URL', 'no-es-url'],
  ])('rechaza un origen %s y nombra solo PANEL_URL', (_motivo, valor) => {
    const e = errorDe(() => cargarConfig(esquemaApi, produccion({ PANEL_URL: valor })));
    expect(e.variables).toEqual(['PANEL_URL']);
  });

  it('rechaza también en local un valor inválido (el defecto solo vale si falta)', () => {
    const e = errorDe(() => cargarConfig(esquemaApi, { PANEL_URL: 'https://panel.inventada.example/ruta' }));
    expect(e.variables).toEqual(['PANEL_URL']);
  });

  it('el error no repite el valor ni la clave de las credenciales', () => {
    const e = errorDe(() =>
      cargarConfig(esquemaApi, produccion({ PANEL_URL: 'https://usuario:clave-INVENTADA@panel.inventada.example/ruta-secreta' })),
    );
    const texto = [inspect(e, { depth: null, showHidden: true }), JSON.stringify(e), String(e)].join('\n');
    expect(texto).not.toContain('clave-INVENTADA');
    expect(texto).not.toContain('ruta-secreta');
    expect(texto).not.toContain('panel.inventada.example');
  });

  it.each([
    ['worker', esquemaWorker],
    ['migraciones', esquemaMigraciones],
  ] as const)('%s no la declara: un PANEL_URL inválido se ignora y no aparece en su config', (_n, esquema) => {
    const config = cargarConfig(esquema, { PANEL_URL: 'no-es-url' });
    expect(config).not.toHaveProperty('panelUrl');
  });
});

describe('esquemaApi · API_PROXY_CONFIABLE', () => {
  it('vacía por defecto: sin la variable, o vacía o en blanco, es una lista vacía', () => {
    expect(cargarConfig(esquemaApi, {}).proxyConfiable).toEqual([]);
    expect(cargarConfig(esquemaApi, { API_PROXY_CONFIABLE: '' }).proxyConfiable).toEqual([]);
    expect(cargarConfig(esquemaApi, { API_PROXY_CONFIABLE: '   ' }).proxyConfiable).toEqual([]);
  });

  it('en producción también es opcional', () => {
    expect(cargarConfig(esquemaApi, produccion({ PANEL_URL: PANEL_INVENTADO })).proxyConfiable).toEqual([]);
  });

  it.each([
    ['10.0.0.1', ['10.0.0.1']],
    ['10.0.0.0/8', ['10.0.0.0/8']],
    ['10.0.0.1,172.16.0.0/12', ['10.0.0.1', '172.16.0.0/12']],
    [' 10.0.0.1 , 192.168.0.0/16 ', ['10.0.0.1', '192.168.0.0/16']],
    ['::1', ['::1']],
    ['fd00::/8', ['fd00::/8']],
    ['10.0.0.1/32,fd00::1/128', ['10.0.0.1/32', 'fd00::1/128']],
    ['0.0.0.0/0', ['0.0.0.0/0']],
  ])('acepta «%s»', (valor, esperado) => {
    expect(cargarConfig(esquemaApi, { API_PROXY_CONFIABLE: valor }).proxyConfiable).toEqual(esperado);
  });

  it.each([
    'abc',
    '*',
    'true',
    'loopback',
    '10.0.0.256',
    '10.0.0',
    '10.0.0.1/33',
    '10.0.0.1/-1',
    '10.0.0.1/',
    '10.0.0.1/8/8',
    '::1/129',
    'fd00::/abc',
    '10.0.0.1,',
    '10.0.0.1,abc',
    ',10.0.0.1',
  ])('rechaza «%s» y nombra solo API_PROXY_CONFIABLE', (valor) => {
    const e = errorDe(() => cargarConfig(esquemaApi, { API_PROXY_CONFIABLE: valor }));
    expect(e.variables).toEqual(['API_PROXY_CONFIABLE']);
  });

  it('nombra las dos variables cuando fallan a la vez, en orden alfabético', () => {
    const e = errorDe(() =>
      cargarConfig(esquemaApi, { PANEL_URL: 'no-es-url', API_PROXY_CONFIABLE: 'abc', DATABASE_URL: 'no-es-url' }),
    );
    expect(e.variables).toEqual(['API_PROXY_CONFIABLE', 'DATABASE_URL', 'PANEL_URL']);
  });

  it('la lista no se comparte entre cargas: cada config tiene la suya', () => {
    const a = cargarConfig(esquemaApi, {});
    const b = cargarConfig(esquemaApi, {});
    expect(a.proxyConfiable).not.toBe(b.proxyConfiable);
  });

  it('la config completa es la forma de ConfigApi: cinco campos y ninguno más', () => {
    const config = cargarConfig(esquemaApi, { DATABASE_URL: URL_APP, PANEL_URL: PANEL_INVENTADO });
    expect(Object.keys(config).sort()).toEqual(
      ['baseDatosUrl', 'entorno', 'panelUrl', 'proxyConfiable', 'puerto'].sort(),
    );
  });
});
