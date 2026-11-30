// Spec 005 · T6 · Los logs no llevan datos personales (CA-19, ADR 0016): ingreso, fallo, bloqueo, restablecimiento y
// alta solo con `usuarioId`, `rol` y `motivo`. Se comprueba con el logger real de la spec 003 (lista cerrada de
// campos) y, además, con lo que el caso de uso le pasa: así el filtro no tapa un campo de más.
import { crearLogger } from '@regalos/config';
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { hayBase } from '../../../db/test/arnes/index.js';
import {
  cambiarContrasena,
  crearUsuario,
  generarEnlace,
  ingresar,
  restablecer,
  suspenderUsuario,
  type LogAcceso,
} from '../../src/acceso/index.js';
import {
  CONTRASENA,
  IP_A,
  NUEVA,
  T2,
  U,
  actorConSesion,
  cerrarAcceso,
  crearEntorno,
  errorDe,
  prepararAcceso,
  reiniciar,
  sha256,
  tokenDeEnlace,
  type Entorno,
} from './ayuda.js';

vi.setConfig({ testTimeout: 60_000 });
const conBase = await hayBase();

const EVENTOS = ['acceso.ingreso', 'acceso.fallo', 'acceso.bloqueo', 'acceso.restablecimiento', 'acceso.alta'];
const CAMPOS_PERMITIDOS = new Set(['usuarioId', 'rol', 'motivo']);

describe.skipIf(!conBase)('logs del acceso (CA-19)', () => {
  beforeAll(prepararAcceso);
  afterAll(cerrarAcceso);

  let e: Entorno;
  let lineas: string[];
  let consola: ReturnType<typeof vi.spyOn>[] = [];

  beforeEach(async () => {
    lineas = [];
    consola = [];
    const real = crearLogger({ servicio: 'api', destino: { write: (l) => lineas.push(l) }, hora: () => '2026-12-01T15:00:00.000Z' });
    const puente: LogAcceso = { info: (ev, c) => real.info(ev, c as Record<string, unknown>), warn: (ev, c) => real.warn(ev, c as Record<string, unknown>) };
    e = crearEntorno(puente);
    consola = (['log', 'info', 'warn', 'error', 'debug'] as const).map((m) => vi.spyOn(console, m).mockImplementation(() => undefined));
    await reiniciar(e.reloj);
  });

  /** Recorre ingreso, fallo, bloqueo, restablecimiento y alta con datos reconocibles y devuelve lo secreto que no debe salir. */
  async function recorrido() {
    const dante = await actorConSesion(e.reloj, U.dante);
    const ana = await actorConSesion(e.reloj, U.ana);
    const ingreso = await ingresar(e.deps, { celular: ' 987 654 321 ', contrasena: CONTRASENA, ip: IP_A });
    for (let i = 0; i < 5; i++) await errorDe(ingresar(e.deps, { celular: '+51 987-654-322', contrasena: 'contrasena-ERRADA-77', ip: IP_A }));
    await errorDe(ingresar(e.deps, { celular: '987654322', contrasena: CONTRASENA, ip: IP_A }));
    await errorDe(ingresar(e.deps, { celular: '987654399', contrasena: 'contrasena-ERRADA-78', ip: IP_A }));
    const alta = await crearUsuario(e.deps, dante, { nombre: 'Gina Reservada', celular: '+51987654377', rol: 'vendedor', tiendaId: T2.id });
    await restablecer(e.deps, { token: tokenDeEnlace(alta.enlace), nueva: 'clave-RESTABLECIDA-5' });
    const { enlace } = await generarEnlace(e.deps, ana, U.beto.id);
    await restablecer(e.deps, { token: tokenDeEnlace(enlace), nueva: 'clave-RESTABLECIDA-6' });
    await cambiarContrasena(e.deps, ana, { actual: CONTRASENA, nueva: NUEVA });
    await suspenderUsuario(e.deps, ana, U.beto.id);
    const hashes = [sha256(ingreso.token).toString('hex'), sha256(ingreso.token).toString('base64url')];
    return {
      secretos: [
        '987654321', '+51987654321', '987 654 321', '51987654321', '987-654-321',
        '987654322', '+51987654322', '987 654 322', '987-654-322',
        '987654399', '987654377', '+51987654377', '654 377', '654377',
        CONTRASENA, NUEVA, 'contrasena-ERRADA-77', 'contrasena-ERRADA-78', 'clave-RESTABLECIDA-5', 'clave-RESTABLECIDA-6',
        ingreso.token, alta.enlace, tokenDeEnlace(alta.enlace), enlace, tokenDeEnlace(enlace),
        '$argon2', 'argon2id',
        'Ana Inventada', 'Beto Inventado', 'Gina Reservada', 'Gina', 'Reservada',
        IP_A, '203.0.113',
        ...hashes,
      ],
    };
  }

  afterEach(() => {
    for (const m of consola) m.mockRestore();
  });

  it('el logger de la spec 003 no recibe ni emite celular, contraseña, token, enlace, hash, nombre ni IP', async () => {
    const { secretos } = await recorrido();
    const salida = lineas.join('\n');
    expect(salida).not.toBe('');
    for (const s of secretos) expect(salida, `«${s}» salió en un log`).not.toContain(s);
    for (const m of consola) expect(m).not.toHaveBeenCalled();
  });

  it('lo que el caso de uso le pasa al log ya viene sin esos datos: solo `usuarioId`, `rol` y `motivo`', async () => {
    const { secretos } = await recorrido();
    const crudo = JSON.stringify(e.eventos);
    for (const s of secretos) expect(crudo, `«${s}» llegó al logger`).not.toContain(s);
    for (const ev of e.eventos) {
      expect(ev.evento).toMatch(/^[a-z_]+(\.[a-z_]+)*$/);
      for (const [campo, valor] of Object.entries(ev.campos ?? {})) {
        expect(CAMPOS_PERMITIDOS.has(campo), `campo «${campo}» en ${ev.evento}`).toBe(true);
        if (campo === 'usuarioId') expect(valor).toMatch(/^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$/);
        if (campo === 'rol') expect(['dueno', 'vendedor', 'administrador', 'operador', 'repartidor']).toContain(valor);
        if (campo === 'motivo') expect(valor).toMatch(/^[A-Za-z][A-Za-z_]{0,63}$/);
      }
    }
  });

  it('se registran los cinco eventos: ingreso, fallo, bloqueo, restablecimiento y alta', async () => {
    await recorrido();
    const vistos = new Set(e.eventos.map((x) => x.evento));
    for (const ev of EVENTOS) expect(vistos, `falta ${ev}`).toContain(ev);
    for (const ev of vistos) expect(EVENTOS).toContain(ev);
  });

  it('el ingreso lleva a quien entró: `usuarioId` y `rol`; el fallo lleva un `motivo`', async () => {
    await ingresar(e.deps, { celular: '987654321', contrasena: CONTRASENA, ip: IP_A });
    await errorDe(ingresar(e.deps, { celular: '987654321', contrasena: NUEVA, ip: IP_A }));
    const ingreso = e.eventos.find((x) => x.evento === 'acceso.ingreso');
    expect(ingreso?.campos).toEqual({ usuarioId: U.ana.id, rol: 'dueno' });
    const fallo = e.eventos.find((x) => x.evento === 'acceso.fallo');
    expect(typeof fallo?.campos?.motivo).toBe('string');
  });
});
