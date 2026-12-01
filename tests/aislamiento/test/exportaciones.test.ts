// Spec 004 · T6 · CA-12 (exportaciones): la API pública de @regalos/db es exactamente el contrato
// de plan.md («Contratos»). Spec 005 · T5: suma `enAcceso`, `crearContextoAccesoGlobal` y `contextoAccesoDeTienda` (ADR 0020). Sin base de datos: corre con `test` y con `test:pg`.
// `Tx`, `ContextoTienda` y `ContextoPlataforma` son tipos y no aparecen en tiempo de ejecución.
import * as db from '@regalos/db';
import { describe, expect, it } from 'vitest';

const FUNCIONES = [
  'cerrarDb',
  'comprobarConexion',
  'contextoAccesoDeTienda',
  'crearContextoAccesoGlobal',
  'crearContextoPlataforma',
  'crearContextoTienda',
  'dbParaBoss',
  'enAcceso',
  'enPlataforma',
  'enPublico',
  'enTienda',
  'tablaDeTienda',
  'tablaGlobal',
] as const;
const ERRORES = ['ContextoAlterado', 'ErrorContexto', 'TransaccionTerminada'] as const;
/** Acceso a la base sin envoltorio: retirado en H-6. */
const RETIRADAS = ['obtenerDb', 'obtenerPool', 'urlBase'] as const;

const exportado = db as unknown as Record<string, unknown>;

describe('CA-12 · exportaciones de @regalos/db', () => {
  it.each(RETIRADAS)('no exporta %s', (nombre) => {
    expect(Object.keys(db)).not.toContain(nombre);
  });

  it('exporta exactamente el contrato (agregar algo exige enmendar la spec)', () => {
    expect(Object.keys(db).sort()).toEqual([...FUNCIONES, ...ERRORES, 'schema'].sort());
  });

  it.each(FUNCIONES)('%s es una función', (nombre) => {
    expect(typeof exportado[nombre]).toBe('function');
  });

  it.each(ERRORES)('%s es una clase de error propia', (nombre) => {
    const Clase = exportado[nombre] as new (mensaje?: string) => Error;
    const error = new Clase('prueba');
    expect(error).toBeInstanceOf(Error);
    expect(error).toBeInstanceOf(Clase);
    for (const otro of ERRORES.filter((o) => o !== nombre)) {
      expect(error).not.toBeInstanceOf(exportado[otro] as new () => Error);
    }
  });

  it('`schema` es un espacio de nombres (objeto)', () => {
    expect(typeof db.schema).toBe('object');
    expect(db.schema).not.toBeNull();
  });
});
