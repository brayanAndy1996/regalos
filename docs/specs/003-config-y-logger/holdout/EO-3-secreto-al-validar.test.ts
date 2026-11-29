// EO-3 · Secreto impreso al fallar la validación: la clave de DATABASE_URL o el valor inválido en la salida o en la excepción.
import { inspect } from 'node:util';
import { describe, expect, it } from 'vitest';
import {
  cargarConfig,
  ErrorConfig,
  esquemaApi,
  esquemaMigraciones,
  esquemaWorker,
} from '../../../../packages/config/src/index.js';
import { cargarConfigWeb } from '../../../../packages/config/src/web.js';
import { CLAVE, URL_INDEX, URL_WEB, aLineas, correrNode, loggerCapturado, sinDatos } from './ayuda.js';

const PUERTO_MALO = 'puerto-INVENTADO-77';
const EXTRA = ['postgres://', 'postgresql://', 'mysql://', 'ftp://', 'javascript:', 'local host', '@localhost', PUERTO_MALO];

/** Todo lo que un `console.error(e)`, un `JSON.stringify` o un reportero de errores podría imprimir. */
function volcar(e: unknown): string {
  const partes = [
    String(e),
    inspect(e, { showHidden: true, depth: null, getters: true }),
    JSON.stringify(e) ?? '',
  ];
  if (e instanceof Error) partes.push(e.message, e.stack ?? '');
  return partes.join('\n');
}

function fallo(fn: () => unknown): ErrorConfig {
  let capturado: unknown;
  try {
    fn();
  } catch (e) {
    capturado = e;
  }
  expect(capturado).toBeInstanceOf(ErrorConfig);
  return capturado as ErrorConfig;
}

describe('EO-3 · secreto impreso al fallar la validación', () => {
  const casos = [
    {
      nombre: 'api: protocolo ajeno con clave y puerto no numérico',
      esquema: esquemaApi,
      fuente: { ENTORNO: 'produccion', DATABASE_URL: `mysql://u:${CLAVE}@localhost:5432/x`, PORT: PUERTO_MALO },
      variables: ['DATABASE_URL', 'PORT'],
    },
    {
      nombre: 'worker: URL con espacio en el host',
      esquema: esquemaWorker,
      fuente: { DATABASE_URL: `postgres://u:${CLAVE}@local host:5432/x` },
      variables: ['DATABASE_URL'],
    },
    {
      nombre: 'migraciones: la clave sola, sin URL',
      esquema: esquemaMigraciones,
      fuente: { ENTORNO: 'prueba', DATABASE_URL: CLAVE },
      variables: ['DATABASE_URL'],
    },
    {
      nombre: 'api: puerto 0 en la URL',
      esquema: esquemaApi,
      fuente: { ENTORNO: 'produccion', DATABASE_URL: `postgresql://u:${CLAVE}@localhost:0/x` },
      variables: ['DATABASE_URL'],
    },
    {
      nombre: 'api: ENTORNO con la clave',
      esquema: esquemaApi,
      fuente: { ENTORNO: CLAVE, DATABASE_URL: 'postgres://u:otra@localhost:5432/x', PORT: '3000' },
      variables: ['ENTORNO'],
    },
  ];

  for (const caso of casos) {
    it(`ErrorConfig sin valores ni causa (${caso.nombre})`, () => {
      const e = fallo(() => cargarConfig(caso.esquema, caso.fuente));
      expect(e.variables).toEqual(caso.variables);
      expect(Object.prototype.hasOwnProperty.call(e, 'cause')).toBe(false);
      sinDatos(volcar(e), EXTRA);
      for (const k of [...Object.getOwnPropertyNames(e), ...Object.getOwnPropertySymbols(e)]) {
        sinDatos(inspect((e as unknown as Record<PropertyKey, unknown>)[k], { depth: null, showHidden: true }), EXTRA);
      }
    });
  }

  it('cargarConfigOSalir pasa al log solo { variables } y sale con 1 (log y proceso falsos)', () => {
    const r = correrNode(
      `import { cargarConfigOSalir, esquemaWorker } from ${JSON.stringify(URL_INDEX)};
       const llamadas = [];
       const reg = (nivel) => (...args) => llamadas.push([nivel, ...args]);
       const log = { debug: reg('debug'), info: reg('info'), warn: reg('warn'), error: reg('error') };
       const proceso = { exit(codigo) { process.stdout.write(JSON.stringify({ codigo, llamadas }) + '\\n'); process.exit(7); } };
       cargarConfigOSalir(esquemaWorker, log, proceso);`,
      { ENTORNO: 'produccion', DATABASE_URL: `mysql://u:${CLAVE}@localhost:5432/x` },
    );
    expect(r.codigo).toBe(7);
    sinDatos(r.salida, EXTRA);
    const ls = aLineas(r.stdout);
    expect(ls).toEqual([{ codigo: 1, llamadas: [['error', 'config.invalida', { variables: ['DATABASE_URL'] }]] }]);
  });

  it('el logger real con { variables } inválidas no saca el valor', () => {
    const c = loggerCapturado();
    c.log.error('config.invalida', { variables: ['DATABASE_URL', `postgres://u:${CLAVE}@localhost:5432/x`] });
    sinDatos(c.texto(), EXTRA);
  });

  it('proceso real (servidor): una sola línea JSON, sale con 1, sin clave ni valores', () => {
    const r = correrNode(
      `import { cargarConfigOSalir, crearLogger, esquemaApi } from ${JSON.stringify(URL_INDEX)};
       const log = crearLogger({ servicio: 'api' });
       cargarConfigOSalir(esquemaApi, log);`,
      { ENTORNO: 'produccion', DATABASE_URL: `postgres://u:${CLAVE}@localhost:99999/x`, PORT: PUERTO_MALO },
    );
    expect(r.codigo).toBe(1);
    sinDatos(r.salida, EXTRA);
    const ls = aLineas(r.salida);
    expect(ls).toHaveLength(1);
    expect(ls[0]).toMatchObject({ evento: 'config.invalida', variables: ['DATABASE_URL', 'PORT'] });
  });

  it('config web: una URL interna inválida con clave no sale en la excepción', () => {
    for (const valor of [`ftp://u:${CLAVE}@interno/api`, `javascript:${CLAVE}`, CLAVE]) {
      const e = fallo(() => cargarConfigWeb({ ENTORNO: 'produccion', API_URL_INTERNA: valor }));
      expect(e.variables).toEqual(['API_URL_INTERNA']);
      sinDatos(volcar(e), EXTRA);
    }
  });

  it('proceso real (web): validarConfigWebAlArrancar escribe una sola línea en stderr y sale con 1', () => {
    const r = correrNode(
      `import { validarConfigWebAlArrancar } from ${JSON.stringify(URL_WEB)};
       validarConfigWebAlArrancar('marketplace');`,
      { NEXT_RUNTIME: 'nodejs', ENTORNO: 'produccion', API_URL_INTERNA: `ftp://u:${CLAVE}@interno/api` },
    );
    expect(r.codigo).toBe(1);
    sinDatos(r.salida, EXTRA);
    expect(r.stdout).toBe('');
    const ls = aLineas(r.stderr);
    expect(ls).toEqual([
      { nivel: 'error', servicio: 'marketplace', evento: 'config.invalida', variables: ['API_URL_INTERNA'] },
    ]);
  });
});
