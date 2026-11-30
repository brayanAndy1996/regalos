// Spec 003 · T13 · Mutation testing de la config web (CA-11; P6). Datos inventados (Ley 29733).
import { describe, expect, it, vi } from 'vitest';
import { validarConfigWebAlArrancar, type ProcesoWeb } from './web.js';

class FalloInventado extends Error {}

describe('validarConfigWebAlArrancar · errores ajenos a la config', () => {
  it('relanza un error que no es ErrorConfig sin escribir en stderr ni salir', () => {
    const salidas: number[] = [];
    const proceso: ProcesoWeb = {
      exit(codigo: number): never {
        salidas.push(codigo);
        throw new Error(`exit(${codigo})`);
      },
    };
    const stderr = vi.spyOn(process.stderr, 'write').mockImplementation(() => true);
    const original = process.env;
    // Una fuente que falla al leerse: el error no es de config y no debe tragarse.
    process.env = new Proxy(
      { ...original, NEXT_RUNTIME: 'nodejs' },
      {
        get(objetivo, clave, receptor) {
          if (clave === 'API_URL_INTERNA') throw new FalloInventado('fallo inventado');
          return Reflect.get(objetivo, clave, receptor) as unknown;
        },
      },
    );
    try {
      expect(() => validarConfigWebAlArrancar('panel', proceso)).toThrow(FalloInventado);
    } finally {
      process.env = original;
      stderr.mockRestore();
    }
    expect(stderr).not.toHaveBeenCalled();
    expect(salidas).toEqual([]);
  });
});

describe('@regalos/config/web en el navegador', () => {
  it('el error dice que es solo de servidor', async () => {
    const global = globalThis as unknown as Record<string, unknown>;
    global.window = {};
    try {
      vi.resetModules();
      await expect(import('./web.js')).rejects.toThrow('@regalos/config/web es solo de servidor');
    } finally {
      delete global.window;
      vi.resetModules();
    }
  });
});
