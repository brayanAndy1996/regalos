// Spec 005 · T6 · Política de sesión por rol (PA-2, CA-7): 30 días sin uso (dueño, vendedor, repartidor) o 12 h
// (administrador, operador); 90 días desde el ingreso para los cinco roles (aclaración del 2026-11-30).
import { describe, expect, it } from 'vitest';
import { politicaDeSesion } from '../../src/acceso/index.js';

const HORA = 3_600_000;
const DIA = 24 * HORA;

describe('politicaDeSesion', () => {
  it.each([
    ['dueno', 30 * DIA],
    ['vendedor', 30 * DIA],
    ['repartidor', 30 * DIA],
    ['administrador', 12 * HORA],
    ['operador', 12 * HORA],
  ] as const)('%s: inactividad %d ms y tope de 90 días', (rol, inactividadMs) => {
    expect(politicaDeSesion(rol)).toEqual({ inactividadMs, duracionMaximaMs: 90 * DIA });
  });
});
