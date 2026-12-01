// Spec 005 · T6 · Contraseñas (PA-1, CA-10, CA-2): argon2id con m ≥ 19456 KiB, t ≥ 2, p = 1; mínimo 8 puntos de
// código; lista local de comunes. Datos inventados.
import { describe, expect, it } from 'vitest';
import { exigirContrasenaFuerte, hashearContrasena, verificarContrasena } from '../../src/acceso/index.js';
import { CONTRASENA, NUEVA, errorSincronoDe, hashReal, mediana } from './ayuda.js';

describe('exigirContrasenaFuerte', () => {
  it.each([CONTRASENA, NUEVA, 'ñu ñu ñu', 'zorro-azul', 'x'.repeat(128), 'ñ'.repeat(8)])('acepta «%s»', (c) => {
    expect(() => exigirContrasenaFuerte(c)).not.toThrow();
  });

  it('acepta 8 caracteres con espacios y «ñ» (sin reglas de composición)', () => {
    expect(() => exigirContrasenaFuerte('ñu ñu ñu')).not.toThrow();
  });

  it.each(['', 'a', 'abc1234', 'ABCdef1', 'ñandúes'])('rechaza «%s» (menos de 8) con CONTRASENA_DEBIL 400', (c) => {
    expect(errorSincronoDe(() => exigirContrasenaFuerte(c))).toMatchObject({ code: 'CONTRASENA_DEBIL', status: 400 });
  });

  it('cuenta puntos de código, no bytes ni unidades UTF-16', () => {
    // 7 «ñ» ocupan 14 bytes y 4 emojis ocupan 8 unidades UTF-16: ninguno llega a 8 caracteres.
    expect(errorSincronoDe(() => exigirContrasenaFuerte('ñ'.repeat(7)))).toMatchObject({ code: 'CONTRASENA_DEBIL' });
    expect(errorSincronoDe(() => exigirContrasenaFuerte('😀'.repeat(4)))).toMatchObject({ code: 'CONTRASENA_DEBIL' });
    expect(() => exigirContrasenaFuerte('😀'.repeat(8))).not.toThrow();
  });

  it.each(['12345678', 'contraseña', 'CONTRASEÑA', 'Contraseña'])(
    'rechaza la común «%s» aunque tenga 8 o más caracteres',
    (c) => {
      expect(errorSincronoDe(() => exigirContrasenaFuerte(c))).toMatchObject({ code: 'CONTRASENA_DEBIL', status: 400 });
    },
  );

  it('una común dentro de una contraseña más larga no la hace débil', () => {
    expect(() => exigirContrasenaFuerte('12345678-INVENTADA')).not.toThrow();
  });
});

describe('hashearContrasena', () => {
  it('es argon2id con m ≥ 19456 KiB, t ≥ 2 y p = 1', async () => {
    const h = await hashearContrasena(CONTRASENA);
    expect(h.startsWith('$argon2id$')).toBe(true);
    const parametros = /\$m=(\d+),t=(\d+),p=(\d+)\$/.exec(h);
    expect(parametros).not.toBeNull();
    expect(Number(parametros?.[1])).toBeGreaterThanOrEqual(19456);
    expect(Number(parametros?.[2])).toBeGreaterThanOrEqual(2);
    expect(Number(parametros?.[3])).toBe(1);
  });

  it('la misma contraseña da hashes distintos (sal) y los dos la verifican', async () => {
    const [a, b] = await Promise.all([hashearContrasena(CONTRASENA), hashearContrasena(CONTRASENA)]);
    expect(a).not.toBe(b);
    expect(await verificarContrasena(a, CONTRASENA)).toBe(true);
    expect(await verificarContrasena(b, CONTRASENA)).toBe(true);
  });

  it('no contiene la contraseña', async () => {
    expect(await hashearContrasena(CONTRASENA)).not.toContain(CONTRASENA);
  });
});

describe('verificarContrasena', () => {
  it('acepta la correcta y rechaza la errada, también por una letra o por mayúsculas', async () => {
    const h = await hashearContrasena(CONTRASENA);
    expect(await verificarContrasena(h, CONTRASENA)).toBe(true);
    expect(await verificarContrasena(h, NUEVA)).toBe(false);
    expect(await verificarContrasena(h, CONTRASENA.toUpperCase())).toBe(false);
    expect(await verificarContrasena(h, CONTRASENA.slice(0, -1))).toBe(false);
    expect(await verificarContrasena(h, '')).toBe(false);
  });

  it('verifica hashes de otros parámetros válidos (por ejemplo, los de la siembra)', async () => {
    expect(await verificarContrasena(await hashReal(CONTRASENA), CONTRASENA)).toBe(true);
  });

  it('sin hash verifica contra el ficticio: siempre falso, también con una contraseña cualquiera', async () => {
    for (const c of [CONTRASENA, NUEVA, '', 'x'.repeat(128)]) expect(await verificarContrasena(null, c)).toBe(false);
  });

  it('sin hash cuesta lo mismo que con hash (CA-2: mediana ≥ 50 %)', async () => {
    const h = await hashReal(CONTRASENA);
    const medir = async (hash: string | null): Promise<number> => {
      const t = [] as number[];
      for (let i = 0; i < 12; i++) {
        const inicio = performance.now();
        await verificarContrasena(hash, NUEVA);
        t.push(performance.now() - inicio);
      }
      return mediana(t);
    };
    const conHash = await medir(h);
    const sinHash = await medir(null);
    expect(sinHash).toBeGreaterThanOrEqual(conHash * 0.5);
  }, 60_000);
});
