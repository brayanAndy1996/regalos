// Spec 005 · T7 · CA-7 (PA-2): vigencia de la sesión con el reloj simulado de la app montada.
// Inactividad: 30 días (dueño, vendedor, repartidor) o 12 h (administrador, operador); tope de 90 días desde el
// ingreso para los cinco roles. Datos inventados (Ley 29733).
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import {
  ANA,
  BETO,
  Cliente,
  DANTE,
  DIA,
  ELSA,
  FITO,
  HORA,
  SEGUNDO,
  borraLaCookie,
  codigoDe,
  hayBase,
  limpiarAcceso,
  montarApp,
  prepararBase,
  sembrarAcceso,
  type AppDePrueba,
  type UsuarioDePrueba,
} from './apoyo.js';

const conBase = await hayBase();

const TOPE = 90 * DIA;
const DE_30_DIAS = [ANA, BETO, FITO] as const;
const DE_12_HORAS = [DANTE, ELSA] as const;

describe.skipIf(!conBase)('CA-7 · vigencia de la sesión', () => {
  let p: AppDePrueba;
  let api: Cliente;

  beforeAll(async () => {
    await prepararBase();
    p = await montarApp();
    api = new Cliente(p.base);
  });
  afterAll(async () => {
    await p?.cerrar();
    await limpiarAcceso();
  });
  beforeEach(async () => {
    p.reloj.reiniciar();
    await sembrarAcceso();
  });

  async function esperar(token: string, status: number, contexto: string): Promise<void> {
    const r = await api.sesion(token);
    expect(r.status, `${contexto}: ${r.resumen}`).toBe(status);
    if (status === 401) {
      expect(codigoDe(r)).toBe('NO_AUTENTICADO');
      expect(borraLaCookie(r), `${contexto}: un 401 borra la cookie`).toBe(true);
    }
  }

  /** Usa la sesión en pasos menores que la inactividad hasta `TOPE - 1 s` (todo 200) y comprueba que a `TOPE + 1 s` cae. */
  async function recorrerHastaElTope(token: string, paso: number, nombre: string): Promise<void> {
    let transcurrido = 0;
    while (transcurrido + paso < TOPE - SEGUNDO) {
      p.reloj.avanzar(paso);
      transcurrido += paso;
      await esperar(token, 200, `${nombre} a ${transcurrido / HORA} h`);
    }
    p.reloj.avanzar(TOPE - SEGUNDO - transcurrido);
    await esperar(token, 200, `${nombre} a 90 días − 1 s`);
    p.reloj.avanzar(2 * SEGUNDO);
    await esperar(token, 401, `${nombre} a 90 días + 1 s`);
  }

  describe('inactividad', () => {
    it.each(DE_30_DIAS)('$rol ($nombre): sin uso 30 días − 1 s sirve y 30 días + 1 s cae', async (u: UsuarioDePrueba) => {
      const sirve = await api.ingresarYObtenerToken(u);
      const cae = await api.ingresarYObtenerToken(u);

      p.reloj.avanzar(30 * DIA - SEGUNDO);
      await esperar(sirve, 200, '30 días − 1 s');
      p.reloj.avanzar(2 * SEGUNDO);
      await esperar(cae, 401, '30 días + 1 s sin uso');
      // La que se usó hace 2 s sigue (la inactividad se cuenta desde el último uso).
      await esperar(sirve, 200, 'usada hace 2 s');
    });

    it.each(DE_12_HORAS)('$rol ($nombre): sin uso 12 h − 1 s sirve y 12 h + 1 s cae', async (u: UsuarioDePrueba) => {
      const sirve = await api.ingresarYObtenerToken(u);
      const cae = await api.ingresarYObtenerToken(u);

      p.reloj.avanzar(12 * HORA - SEGUNDO);
      await esperar(sirve, 200, '12 h − 1 s');
      p.reloj.avanzar(2 * SEGUNDO);
      await esperar(cae, 401, '12 h + 1 s sin uso');
      await esperar(sirve, 200, 'usada hace 2 s');
    });

    it('un usuario de plataforma no hereda los 30 días: Dante a 13 h sin uso cae; Ana a 13 h sigue', async () => {
      const dante = await api.ingresarYObtenerToken(DANTE);
      const ana = await api.ingresarYObtenerToken(ANA);

      p.reloj.avanzar(13 * HORA);

      await esperar(dante, 401, 'administrador a 13 h');
      await esperar(ana, 200, 'dueño a 13 h');
    });
  });

  describe('tope de 90 días desde el ingreso', () => {
    it.each(DE_30_DIAS)('$rol ($nombre): usada cada 29 días, a los 90 días + 1 s del ingreso cae', async (u: UsuarioDePrueba) => {
      const token = await api.ingresarYObtenerToken(u);
      await recorrerHastaElTope(token, 29 * DIA, u.rol);
    }, 60_000);

    it.each(DE_12_HORAS)('$rol ($nombre): usada cada 11 h, a los 90 días + 1 s del ingreso cae (aclaración de PA-2)', async (u: UsuarioDePrueba) => {
      const token = await api.ingresarYObtenerToken(u);
      await recorrerHastaElTope(token, 11 * HORA, u.rol);
    }, 120_000);
  });
});
