// Spec 003 · T13 · Mutation testing del logger: hora por defecto y stdout síncrono (CA-5; P3). Datos inventados.
import fs from 'node:fs';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { crearLogger, type DestinoLog } from './logger.js';

const ISO = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}\.\d{3}Z$/;

afterEach(() => {
  vi.restoreAllMocks();
});

describe('crearLogger · hora por defecto', () => {
  it('sin `hora` inyectada emite `hora` ISO en UTC y nunca `time`', () => {
    const escrituras: string[] = [];
    const destino: DestinoLog = { write: (linea) => escrituras.push(linea) };
    crearLogger({ servicio: 'worker', destino }).info('trabajo.iniciado');
    expect(escrituras).toHaveLength(1);
    const linea = JSON.parse(escrituras[0] as string) as Record<string, unknown>;
    expect(Object.keys(linea).sort()).toEqual(['evento', 'hora', 'nivel', 'servicio']);
    expect(linea.hora).toMatch(ISO);
    expect(escrituras[0]).not.toContain('"time"');
  });
});

describe('crearLogger · destino por defecto', () => {
  it('sin `destino` escribe en stdout (fd 1) de forma síncrona', () => {
    const escritas: { fd: number; texto: string }[] = [];
    vi.spyOn(fs, 'writeSync').mockImplementation(((fd: number, datos: string | Uint8Array) => {
      const texto = typeof datos === 'string' ? datos : Buffer.from(datos).toString('utf8');
      escritas.push({ fd, texto });
      return Buffer.byteLength(texto);
    }) as typeof fs.writeSync);

    crearLogger({ servicio: 'api', hora: () => '2026-11-29T15:04:05.000Z' }).info('servidor.iniciado', {
      puerto: 3000,
    });

    // Sin esperar: con escritura asíncrona aquí no habría nada todavía.
    expect(escritas).toHaveLength(1);
    expect(escritas[0]?.fd).toBe(1);
    expect(JSON.parse(escritas[0]?.texto ?? '')).toMatchObject({
      nivel: 'info',
      servicio: 'api',
      evento: 'servidor.iniciado',
      puerto: 3000,
    });
  });
});
