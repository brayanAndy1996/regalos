// Spec 005 · T6 · Tokens de sesión y de enlace (ADR 0011; CA-4, CA-13): 32 bytes en base64url, solo se guarda su SHA-256.
import { createHash } from 'node:crypto';
import { describe, expect, it } from 'vitest';
import { generarToken, hashDeToken, tieneFormaDeToken } from '../../src/acceso/index.js';

const BASE64URL_43 = /^[A-Za-z0-9_-]{43}$/;

describe('generarToken', () => {
  it('da 43 caracteres base64url (256 bits) y nunca repite', () => {
    const tokens = Array.from({ length: 200 }, () => generarToken());
    for (const t of tokens) expect(t).toMatch(BASE64URL_43);
    expect(new Set(tokens).size).toBe(200);
  });

  it('decodifica a 32 bytes', () => {
    expect(Buffer.from(generarToken(), 'base64url')).toHaveLength(32);
  });
});

describe('hashDeToken', () => {
  it('es el SHA-256 del texto del token, de 32 bytes', () => {
    const t = generarToken();
    const h = hashDeToken(t);
    expect(h).toBeInstanceOf(Buffer);
    expect(h).toHaveLength(32);
    expect(h.equals(createHash('sha256').update(t).digest())).toBe(true);
  });

  it('es determinista y distinto para tokens distintos', () => {
    expect(hashDeToken('a'.repeat(43)).equals(hashDeToken('a'.repeat(43)))).toBe(true);
    expect(hashDeToken('a'.repeat(43)).equals(hashDeToken('b'.repeat(43)))).toBe(false);
  });
});

describe('tieneFormaDeToken', () => {
  it('acepta exactamente 43 caracteres base64url', () => {
    expect(tieneFormaDeToken(generarToken())).toBe(true);
    expect(tieneFormaDeToken('A'.repeat(43))).toBe(true);
    expect(tieneFormaDeToken('-_'.repeat(21) + 'a')).toBe(true);
  });

  it.each([
    ['vacío', ''],
    ['42 caracteres', 'A'.repeat(42)],
    ['44 caracteres', 'A'.repeat(44)],
    ['relleno «=»', 'A'.repeat(42) + '='],
    ['alfabeto estándar «+»', 'A'.repeat(42) + '+'],
    ['alfabeto estándar «/»', 'A'.repeat(42) + '/'],
    ['espacio', 'A'.repeat(42) + ' '],
    ['salto de línea al final', 'A'.repeat(43) + '\n'],
    ['letra con tilde', 'A'.repeat(42) + 'ñ'],
    ['muy largo', 'A'.repeat(5000)],
  ])('rechaza %s', (_nombre, texto) => {
    expect(tieneFormaDeToken(texto)).toBe(false);
  });
});
