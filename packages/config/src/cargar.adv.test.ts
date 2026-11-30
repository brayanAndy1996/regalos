// Spec 003 · T11 · Ronda adversarial 1 sobre la config (CA-1, CA-2, CA-4, CA-11).
// Datos inventados (Ley 29733).
import { inspect } from 'node:util';
import { describe, expect, it } from 'vitest';
import { cargarConfig, ErrorConfig } from './cargar.js';
import { esquemaApi } from './esquemas.js';
import { cargarConfigWeb } from './web.js';

const CLAVE = 'clave-INVENTADA-123';
const URL_CON_CLAVE = `postgres://u:${CLAVE}@localhost:5432/x`;

function variablesDe(fuente: Record<string, string | undefined>): string[] | 'valida' {
  try {
    cargarConfig(esquemaApi, fuente);
    return 'valida';
  } catch (e) {
    if (e instanceof ErrorConfig) return e.variables;
    throw e;
  }
}

describe('adversario · PORT en notaciones raras', () => {
  it.each(['0x10', '1e3', ' 80', '80 ', '+80', '80.0', '0b101', '0o17', '80 ', '８０', ''])(
    'PORT=%j se rechaza como entero decimal',
    (puerto) => {
      expect(variablesDe({ DATABASE_URL: 'postgres://u:p@localhost:5432/x', PORT: puerto })).toEqual(['PORT']);
    },
  );
});

describe('adversario · ENTORNO', () => {
  it.each(['Produccion', 'PRODUCCION', 'produccion ', 'production', ''])(
    'ENTORNO=%j no cae en desarrollo con defectos locales',
    (entorno) => {
      expect(variablesDe({ ENTORNO: entorno })).toContain('ENTORNO');
    },
  );
});

describe('adversario · el secreto nunca viaja en el error', () => {
  it('ni message, ni stack, ni inspect, ni JSON, ni cause llevan la clave o el valor inválido', () => {
    let error: unknown;
    try {
      cargarConfig(esquemaApi, { ENTORNO: 'produccion', DATABASE_URL: `${URL_CON_CLAVE}9999999`, PORT: 'abc' });
    } catch (e) {
      error = e;
    }
    expect(error).toBeInstanceOf(ErrorConfig);
    const textos = [
      String(error),
      (error as Error).stack ?? '',
      inspect(error, { depth: 10, showHidden: true }),
      JSON.stringify(error),
      inspect((error as Error).cause, { depth: 10 }),
    ].join('\n');
    expect(textos).not.toContain(CLAVE);
    expect(textos).not.toContain('postgres://');
    expect(textos).not.toContain('abc');
  });
});

describe('adversario · config web', () => {
  it.each(['javascript:alert(1)', 'file:///etc/passwd', 'http://', 'http://a b', 'no-es-url'])(
    'API_URL_INTERNA=%j se rechaza',
    (url) => {
      expect(() => cargarConfigWeb({ API_URL_INTERNA: url })).toThrow(ErrorConfig);
    },
  );

  it('la config web no trae variables de servidor aunque la fuente las tenga', () => {
    const config = cargarConfigWeb({ DATABASE_URL: URL_CON_CLAVE, API_URL_INTERNA: 'http://localhost:3000/api' });
    expect(JSON.stringify(config)).not.toContain(CLAVE);
    expect(Object.isFrozen(config)).toBe(true);
  });
});
