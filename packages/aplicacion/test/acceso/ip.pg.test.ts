// Spec 005 · T19 · Qué IP y qué celular cuenta el límite de intentos (CA-12, PA-3): `identificarIp` y las claves de conteo.
// Puras (sin base), pero van como `.pg.test.ts` para correr en la cobertura y en los mutantes de `test:pg`.
// Datos inventados (Ley 29733): IPs de documentación (RFC 5737 y 3849).
import { createHash } from 'node:crypto';
import { describe, expect, it } from 'vitest';
import { claveDeCelular, claveDeIp, identificarIp } from '../../src/acceso/intentos.js';

const sha256 = (texto: string): Buffer => createHash('sha256').update(texto).digest();

describe('identificarIp', () => {
  it.each([
    ['203.0.113.10', '203.0.113.10'],
    ['no-es-una-ip', 'no-es-una-ip'],
    ['::ffff:203.0.113.10', '203.0.113.10'],
    ['::FFFF:203.0.113.10', '203.0.113.10'],
    ['::ffff:10.0.0.1', '10.0.0.1'],
    ['abc::ffff:1.2.3.4', 'abc:0:0:0'],
    ['::ffff:1.2.3.4.5', '0:0:0:0'],
    ['::ffff:1.2.3', '0:0:0:0'],
  ])('IPv4 o IPv4 mapeada a IPv6: %s → %s', (entrada, esperada) => {
    expect(identificarIp(entrada)).toBe(esperada);
  });

  it.each([
    ['2001:db8:1:2:3:4:5:6', '2001:db8:1:2'],
    ['2001:0DB8:0001:0002::1', '2001:db8:1:2'],
    ['2001:db8:1:2:aaaa:bbbb:cccc:dddd', '2001:db8:1:2'],
    ['2001:db8::1', '2001:db8:0:0'],
    ['::1', '0:0:0:0'],
    ['::', '0:0:0:0'],
    ['1:2:3:4:5:6:7::', '1:2:3:4'],
    ['1:2:3:4:5:6:7::8', '1:2:3:4'],
    ['1::', '1:0:0:0'],
    ['2001:db8:0:0:0:0:0:1%eth0', '2001:db8:0:0'],
    ['fe80::1%eth0', 'fe80:0:0:0'],
  ])('IPv6 se cuenta por red /64: %s → %s', (entrada, esperada) => {
    expect(identificarIp(entrada)).toBe(esperada);
  });

  it.each([
    ['dos «::»', '1::2::3'],
    ['pocos grupos sin «::»', '1:2:3'],
    ['siete grupos sin «::»', '1:2:3:4:5:6:7'],
    ['nueve grupos sin «::»', '1:2:3:4:5:6:7:8:9'],
    ['«::» con nueve grupos', '1:2:3:4:5:6:7:8::9'],
  ])('una IPv6 mal formada (%s) se cuenta tal cual', (_nombre, entrada) => {
    expect(identificarIp(entrada)).toBe(entrada);
  });

  it('dos direcciones de la misma red /64 cuentan juntas y las de redes distintas no', () => {
    expect(identificarIp('2001:db8:1:2::1')).toBe(identificarIp('2001:db8:1:2:ffff:ffff:ffff:ffff'));
    expect(identificarIp('2001:db8:1:2::1')).not.toBe(identificarIp('2001:db8:1:3::1'));
    expect(identificarIp('2001:db8:1:2::1')).not.toBe(identificarIp('2001:db8:2:2::1'));
  });
});

describe('claves de conteo', () => {
  it('la clave del celular es el SHA-256 de «celular:» y el celular normalizado, no el celular', () => {
    const clave = claveDeCelular('+51987654321');
    expect(clave.equals(sha256('celular:+51987654321'))).toBe(true);
    expect(clave.toString('utf8')).not.toContain('987654321');
  });

  it('la clave de la IP es el SHA-256 de «ip:» y la red identificada', () => {
    expect(claveDeIp('203.0.113.10').equals(sha256('ip:203.0.113.10'))).toBe(true);
    expect(claveDeIp('2001:db8:1:2::9').equals(sha256('ip:2001:db8:1:2'))).toBe(true);
    expect(claveDeIp('::ffff:203.0.113.10').equals(claveDeIp('203.0.113.10'))).toBe(true);
  });

  it('el celular y la IP no comparten claves aunque el texto coincida', () => {
    expect(claveDeIp('+51987654321').equals(claveDeCelular('+51987654321'))).toBe(false);
  });
});
