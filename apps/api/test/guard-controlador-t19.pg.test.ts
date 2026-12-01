// Spec 005 · T19 · El guard y el controlador del acceso con los casos de uso reemplazados por espías: lo que el guard
// decide por sí mismo (tipo de petición, `Origin`, rol, contexto, cookie borrada) y cómo el controlador arma la llamada
// (IP, cookie, actor, `tiendaId` del administrador). La cadena completa con la base está en las demás pruebas HTTP.
// Sin base. Datos inventados (Ley 29733).
import 'reflect-metadata';
import { call } from '@orpc/server';
import type { ExecutionContext } from '@nestjs/common';
import * as aplicacion from '@regalos/aplicacion';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { AccesoController } from '../src/acceso/acceso.controller.js';
import { AccesoGuard } from '../src/acceso/acceso.guard.js';
import { cookieBorrada } from '../src/acceso/cookie.js';

vi.mock('@regalos/aplicacion', async (importOriginal) => {
  const original = await importOriginal<typeof import('@regalos/aplicacion')>();
  return {
    ...original,
    validarSesion: vi.fn(),
    ingresar: vi.fn(),
    salir: vi.fn(),
    crearUsuario: vi.fn(),
    cambiarContrasena: vi.fn(),
    cerrarOtrasSesiones: vi.fn(),
    restablecer: vi.fn(),
    listarUsuarios: vi.fn(),
    obtenerUsuario: vi.fn(),
    suspenderUsuario: vi.fn(),
    reactivarUsuario: vi.fn(),
    eliminarUsuario: vi.fn(),
    generarEnlace: vi.fn(),
    cerrarSesionesDeUsuario: vi.fn(),
  };
});

const m = vi.mocked(aplicacion);

const T1 = '0192f0a0-0000-7000-8000-000000000001';
const ID_ANA = '0192f0a0-0000-7000-8000-000000000101';
const ID_BETO = '0192f0a0-0000-7000-8000-000000000102';
const ID_DANTE = '0192f0a0-0000-7000-8000-000000000104';
const PANEL = 'http://localhost:3001';
const TOKEN = 'abcdefghijklmnopqrstuvwxyzABCDEFGHIJKLMNOP-_0123456';

const sesionDe = (id: string, nombre: string, rol: string, tiendaId: string | null) => ({
  usuario: { id, nombre, rol, tiendaId },
  sesionId: '0192f0a0-0000-7000-8000-0000000000aa',
  venceEn: new Date('2027-03-01T00:00:00Z'),
});
const ANA = sesionDe(ID_ANA, 'Ana Inventada', 'dueno', T1);
const DANTE = sesionDe(ID_DANTE, 'Dante Inventado', 'administrador', null);

beforeEach(() => {
  vi.clearAllMocks();
});

// ── Guard ──────────────────────────────────────────────────────────────

const procedimiento = (acceso: unknown) => ({
  '~orpc': { route: { method: 'POST', path: '/ruta' }, meta: acceso === undefined ? {} : { acceso } },
});

interface Montaje {
  guard: AccesoGuard;
  contexto: ExecutionContext;
  req: { method: string; headers: Record<string, string | undefined>; actorAcceso?: unknown };
  res: { append: ReturnType<typeof vi.fn> };
  llamadasAlManejador: () => number;
}

function montar(
  acceso: unknown,
  peticion: { method?: string; origin?: string; cookie?: string; tipo?: string } = {},
  panelUrl = PANEL,
): Montaje {
  let llamadas = 0;
  const manejador = function () {
    llamadas++;
    return procedimiento(acceso);
  };
  const controlador = new (class Controlador {})();
  const guard = new AccesoGuard(
    { get: () => controlador } as never,
    { config: { panelUrl } } as never,
    { deps: 'de-mentira' } as never,
  );
  const req = {
    method: peticion.method ?? 'POST',
    headers: { origin: peticion.origin, cookie: peticion.cookie },
  } as Montaje['req'];
  const res = { append: vi.fn() };
  const contexto = {
    getType: () => peticion.tipo ?? 'http',
    switchToHttp: () => ({ getRequest: () => req, getResponse: () => res }),
    getHandler: () => manejador,
    getClass: () => controlador.constructor,
  } as unknown as ExecutionContext;
  return { guard, contexto, req, res, llamadasAlManejador: () => llamadas };
}

const rechazo = async (p: Promise<unknown>): Promise<{ code?: string; status?: number } | undefined> =>
  p.then(
    () => undefined,
    (e: unknown) => e as { code?: string; status?: number },
  );

describe('AccesoGuard', () => {
  it('una petición que no es HTTP se niega', async () => {
    const x = montar('publico', { tipo: 'rpc' });
    expect(await rechazo(x.guard.canActivate(x.contexto))).toMatchObject({ code: 'PROHIBIDO', status: 403 });
    expect(x.llamadasAlManejador()).toBe(0);
  });

  it('una ruta sin acceso declarado se niega, aunque haya sesión y Origin', async () => {
    m.validarSesion.mockResolvedValue(ANA as never);
    const x = montar(undefined, { origin: PANEL, cookie: `__Host-sesion=${TOKEN}` });
    expect(await rechazo(x.guard.canActivate(x.contexto))).toMatchObject({ code: 'PROHIBIDO', status: 403 });
    expect(m.validarSesion).not.toHaveBeenCalled();
  });

  it.each([
    ['sin Origin', undefined],
    ['con otro origen', 'https://ataque.example'],
    ['con el origen del panel y una barra final', `${PANEL}/`],
    ['con el origen del panel y otro puerto', 'http://localhost:3002'],
  ])('un POST %s se niega antes de mirar la sesión, también en una ruta pública', async (_nombre, origin) => {
    for (const acceso of ['publico', ['dueno']]) {
      const x = montar(acceso, { method: 'POST', origin, cookie: `__Host-sesion=${TOKEN}` });
      expect(await rechazo(x.guard.canActivate(x.contexto))).toMatchObject({ code: 'PROHIBIDO', status: 403 });
    }
    expect(m.validarSesion).not.toHaveBeenCalled();
  });

  it.each(['post', 'POST', 'PUT', 'PATCH', 'DELETE'])('%s exige el Origin del panel', async (metodo) => {
    const x = montar('publico', { method: metodo, origin: undefined });
    expect(await rechazo(x.guard.canActivate(x.contexto))).toMatchObject({ code: 'PROHIBIDO' });
    const y = montar('publico', { method: metodo, origin: PANEL });
    await expect(y.guard.canActivate(y.contexto)).resolves.toBe(true);
  });

  it.each(['GET', 'get', 'HEAD', 'head', 'OPTIONS', 'options'])('%s no exige Origin', async (metodo) => {
    const x = montar('publico', { method: metodo });
    await expect(x.guard.canActivate(x.contexto)).resolves.toBe(true);
  });

  it('el origen del panel sale de la URL de la config, sin ruta', async () => {
    const x = montar('publico', { method: 'POST', origin: 'https://panel.regalos.example' }, 'https://panel.regalos.example/restablecer?x=1');
    await expect(x.guard.canActivate(x.contexto)).resolves.toBe(true);
  });

  it('una ruta pública no valida la sesión ni deja actor', async () => {
    const x = montar('publico', { origin: PANEL });
    await expect(x.guard.canActivate(x.contexto)).resolves.toBe(true);
    expect(m.validarSesion).not.toHaveBeenCalled();
    expect(x.req.actorAcceso).toBeUndefined();
  });

  it('valida la cookie con las dependencias y deja el actor con el contexto de su tienda', async () => {
    m.validarSesion.mockResolvedValue(ANA as never);
    const x = montar(['dueno', 'vendedor'], { origin: PANEL, cookie: `otra=1; __Host-sesion=${TOKEN}` });

    await expect(x.guard.canActivate(x.contexto)).resolves.toBe(true);

    expect(m.validarSesion).toHaveBeenCalledWith({ deps: 'de-mentira' }, TOKEN);
    expect(x.req.actorAcceso).toEqual({ usuario: ANA.usuario, sesionId: ANA.sesionId, contexto: { tiendaId: T1 } });
    expect(x.res.append).not.toHaveBeenCalled();
  });

  it('un rol de plataforma recibe el contexto de plataforma con su rol, nunca el de tienda', async () => {
    m.validarSesion.mockResolvedValue(DANTE as never);
    const x = montar(['administrador'], { origin: PANEL, cookie: `__Host-sesion=${TOKEN}` });
    await expect(x.guard.canActivate(x.contexto)).resolves.toBe(true);
    expect(x.req.actorAcceso).toMatchObject({ contexto: { origen: 'administrador' } });
    expect(x.req.actorAcceso).not.toMatchObject({ contexto: { tiendaId: expect.anything() } });
  });

  it.each(['operador', 'repartidor'])('%s también recibe el contexto de plataforma con su rol', async (rol) => {
    m.validarSesion.mockResolvedValue(sesionDe(ID_DANTE, 'Elsa Inventada', rol, null) as never);
    const x = montar([rol], { origin: PANEL, cookie: `__Host-sesion=${TOKEN}` });
    await expect(x.guard.canActivate(x.contexto)).resolves.toBe(true);
    expect(x.req.actorAcceso).toMatchObject({ contexto: { origen: rol } });
  });

  it('un rol fuera de la lista se niega y no deja actor', async () => {
    m.validarSesion.mockResolvedValue(sesionDe(ID_BETO, 'Beto Inventado', 'vendedor', T1) as never);
    const x = montar(['dueno', 'administrador'], { origin: PANEL, cookie: `__Host-sesion=${TOKEN}` });
    expect(await rechazo(x.guard.canActivate(x.contexto))).toMatchObject({ code: 'PROHIBIDO', status: 403 });
    expect(x.req.actorAcceso).toBeUndefined();
  });

  it.each(['dueno', 'vendedor'])('un %s sin tienda en la sesión se niega (nunca un contexto de plataforma)', async (rol) => {
    m.validarSesion.mockResolvedValue(sesionDe(ID_ANA, 'Ana Inventada', rol, null) as never);
    const x = montar([rol], { origin: PANEL, cookie: `__Host-sesion=${TOKEN}` });
    expect(await rechazo(x.guard.canActivate(x.contexto))).toMatchObject({ code: 'PROHIBIDO', status: 403 });
    expect(x.req.actorAcceso).toBeUndefined();
  });

  it('con NO_AUTENTICADO borra la cookie y relanza el mismo error', async () => {
    const error = Object.assign(new Error('no autenticado'), { code: 'NO_AUTENTICADO', status: 401 });
    m.validarSesion.mockRejectedValue(error);
    const x = montar(['dueno'], { origin: PANEL, cookie: `__Host-sesion=${TOKEN}` });
    await expect(x.guard.canActivate(x.contexto)).rejects.toBe(error);
    expect(x.res.append).toHaveBeenCalledExactlyOnceWith('Set-Cookie', cookieBorrada());
  });

  it.each([
    ['otro error con nombre', Object.assign(new Error('x'), { code: 'ACCESO_SUSPENDIDO' })],
    ['un error de la base', new Error('connection refused')],
    ['un valor que no es objeto', 'texto'],
    ['null', null],
    ['undefined', undefined],
  ])('con %s no borra la cookie y relanza lo mismo', async (_nombre, error) => {
    m.validarSesion.mockRejectedValue(error);
    const x = montar(['dueno'], { origin: PANEL, cookie: `__Host-sesion=${TOKEN}` });
    await expect(x.guard.canActivate(x.contexto)).rejects.toBe(error);
    expect(x.res.append).not.toHaveBeenCalled();
  });

  it('sin cookie pasa `undefined` a la validación', async () => {
    m.validarSesion.mockRejectedValue(Object.assign(new Error('x'), { code: 'NO_AUTENTICADO' }));
    const x = montar(['dueno'], { origin: PANEL });
    await rechazo(x.guard.canActivate(x.contexto));
    expect(m.validarSesion).toHaveBeenCalledWith({ deps: 'de-mentira' }, undefined);
  });

  it('busca el controlador en cualquier módulo (`strict: false`)', async () => {
    const get = vi.fn(() => new (class Controlador {})());
    const guard = new AccesoGuard({ get } as never, { config: { panelUrl: PANEL } } as never, {} as never);
    const clase = class Clase {};
    const contexto = {
      getType: () => 'http',
      switchToHttp: () => ({ getRequest: () => ({ method: 'GET', headers: {} }), getResponse: () => ({}) }),
      getHandler: () => () => procedimiento('publico'),
      getClass: () => clase,
    } as unknown as ExecutionContext;
    await guard.canActivate(contexto);
    expect(get).toHaveBeenCalledExactlyOnceWith(clase, { strict: false });
  });

  it('lee la declaración del manejador una sola vez y la recuerda', async () => {
    const x = montar('publico', { method: 'GET' });
    await x.guard.canActivate(x.contexto);
    await x.guard.canActivate(x.contexto);
    expect(x.llamadasAlManejador()).toBe(1);
  });
});

// ── Controlador ────────────────────────────────────────────────────────

const REL0J = new Date('2026-12-01T15:00:00.000Z');
const DEPS = { reloj: { ahora: () => REL0J }, log: { info: vi.fn(), warn: vi.fn() }, panelUrl: PANEL } as never;
const actorDe = (s: typeof ANA) => ({ usuario: s.usuario, sesionId: s.sesionId, contexto: { origen: 'prueba' } });

/** Router del controlador para una petición de mentira; `call` ejecuta el procedimiento sin HTTP. */
const routerCon = (req?: unknown) => new AccesoController(DEPS).acceso(req as never);
const ejecutar = (procedimiento: unknown, entrada?: unknown) => call(procedimiento as never, entrada as never, { context: {} });

describe('AccesoController', () => {
  describe('ingresar', () => {
    const usuario = { id: ID_ANA, nombre: 'Ana Inventada', rol: 'dueno', tiendaId: T1 };
    const salida = (venceEn: Date) => ({ usuario, token: TOKEN, venceEn });
    const entrada = { celular: '987654321', contrasena: 'clave-INVENTADA-123' };

    it('usa la IP de la petición, pone la cookie con la vigencia que falta y devuelve solo el usuario', async () => {
      m.ingresar.mockResolvedValue(salida(new Date(REL0J.getTime() + 90 * 86_400_000 + 500)) as never);
      const append = vi.fn();
      const router = routerCon({ ip: '203.0.113.5', socket: { remoteAddress: '203.0.113.99' }, res: { append } });

      const r = await ejecutar(router.ingresar, entrada);

      expect(r).toEqual({ usuario });
      expect(m.ingresar).toHaveBeenCalledWith(DEPS, { celular: '987654321', contrasena: 'clave-INVENTADA-123', ip: '203.0.113.5' });
      expect(append).toHaveBeenCalledExactlyOnceWith(
        'Set-Cookie',
        `__Host-sesion=${TOKEN}; Max-Age=${90 * 86_400 + 1}; Path=/; HttpOnly; Secure; SameSite=Lax`,
      );
    });

    it('sin `ip` usa la dirección del socket', async () => {
      m.ingresar.mockResolvedValue(salida(new Date(REL0J.getTime() + 1000)) as never);
      await ejecutar(routerCon({ socket: { remoteAddress: '203.0.113.99' }, res: { append: vi.fn() } }).ingresar, entrada);
      expect(m.ingresar).toHaveBeenCalledWith(DEPS, expect.objectContaining({ ip: '203.0.113.99' }));
    });

    it('sin `ip` ni dirección usa el texto vacío; sin petición no hay cookie que poner', async () => {
      m.ingresar.mockResolvedValue(salida(new Date(REL0J.getTime() + 1000)) as never);
      await ejecutar(routerCon({ socket: {}, res: { append: vi.fn() } }).ingresar, entrada);
      expect(m.ingresar).toHaveBeenLastCalledWith(DEPS, expect.objectContaining({ ip: '' }));

      await expect(ejecutar(routerCon(undefined).ingresar, entrada)).resolves.toEqual({ usuario });
      expect(m.ingresar).toHaveBeenLastCalledWith(DEPS, expect.objectContaining({ ip: '' }));
    });

    it('con la petición sin respuesta asociada no falla', async () => {
      m.ingresar.mockResolvedValue(salida(new Date(REL0J.getTime() + 1000)) as never);
      await expect(ejecutar(routerCon({ ip: '203.0.113.5' }).ingresar, entrada)).resolves.toEqual({ usuario });
    });

    it('una sesión que ya venció se manda con Max-Age=0 y una a medio segundo con 1', async () => {
      const append = vi.fn();
      const router = routerCon({ ip: '203.0.113.5', res: { append } });
      m.ingresar.mockResolvedValueOnce(salida(new Date(REL0J.getTime() - 5000)) as never);
      await ejecutar(router.ingresar, entrada);
      expect(append.mock.calls[0]?.[1]).toContain('Max-Age=0;');
      m.ingresar.mockResolvedValueOnce(salida(new Date(REL0J.getTime() + 500)) as never);
      await ejecutar(router.ingresar, entrada);
      expect(append.mock.calls[1]?.[1]).toContain('Max-Age=1;');
    });
  });

  describe('salir y sesion', () => {
    it('salir cierra la sesión del actor y borra la cookie', async () => {
      const append = vi.fn();
      const actorAcceso = actorDe(ANA);
      const r = await ejecutar(routerCon({ actorAcceso, res: { append } }).salir);
      expect(r).toEqual({});
      expect(m.salir).toHaveBeenCalledWith(DEPS, actorAcceso);
      expect(append).toHaveBeenCalledExactlyOnceWith('Set-Cookie', cookieBorrada());
    });

    it('salir con una petición sin respuesta asociada no falla', async () => {
      const actorAcceso = actorDe(ANA);
      await expect(ejecutar(routerCon({ actorAcceso }).salir)).resolves.toEqual({});
      expect(m.salir).toHaveBeenCalledWith(DEPS, actorAcceso);
    });

    it('sesion devuelve el usuario del actor', async () => {
      await expect(ejecutar(routerCon({ actorAcceso: actorDe(ANA) }).sesion)).resolves.toEqual({ usuario: ANA.usuario });
    });

    it.each([
      ['sesion', (r: ReturnType<typeof routerCon>) => r.sesion, undefined],
      ['salir', (r: ReturnType<typeof routerCon>) => r.salir, undefined],
      ['cerrarOtrasSesiones', (r: ReturnType<typeof routerCon>) => r.cerrarOtrasSesiones, undefined],
      [
        'usuarios.suspender',
        (r: ReturnType<typeof routerCon>) => r.usuarios.suspender,
        { id: ID_BETO },
      ],
    ])('%s sin actor en la petición (el guard no corrió) → NO_AUTENTICADO y no llama al caso de uso', async (_n, elegir, entrada) => {
      for (const req of [undefined, {}, { actorAcceso: undefined }]) {
        const error = await ejecutar(elegir(routerCon(req)), entrada).then(
          () => undefined,
          (e: unknown) => e as { code?: string; status?: number },
        );
        expect(error).toMatchObject({ code: 'NO_AUTENTICADO', status: 401 });
      }
      expect(m.salir).not.toHaveBeenCalled();
      expect(m.cerrarOtrasSesiones).not.toHaveBeenCalled();
      expect(m.suspenderUsuario).not.toHaveBeenCalled();
    });
  });

  describe('usuarios.crear', () => {
    const creado = {
      usuario: { id: ID_BETO, nombre: 'Gael Inventado', rol: 'vendedor', tiendaId: T1, celular: '+51987654328', estado: 'activo', tieneContrasena: false },
      enlace: 'http://localhost:3001/restablecer#abc',
    };

    it('un administrador que crea un rol de tienda sin decir la tienda recibe 400 y no se crea nada', async () => {
      const actorAcceso = actorDe(DANTE);
      const error = await ejecutar(routerCon({ actorAcceso }).usuarios.crear, {
        nombre: 'Gael Inventado',
        celular: '987654328',
        rol: 'vendedor',
      }).then(
        () => undefined,
        (e: unknown) => e as { code?: string; status?: number },
      );
      expect(error).toMatchObject({ code: 'BAD_REQUEST', status: 400 });
      expect(m.crearUsuario).not.toHaveBeenCalled();
    });

    it.each([
      ['un administrador con tienda', DANTE, { rol: 'vendedor', tiendaId: T1 }],
      ['un administrador que crea un rol de plataforma', DANTE, { rol: 'operador' }],
      ['un dueño (la tienda sale de su sesión)', ANA, { rol: 'vendedor' }],
    ])('%s pasa al caso de uso con su actor y la entrada validada', async (_n, quien, extra) => {
      m.crearUsuario.mockResolvedValue(creado as never);
      const actorAcceso = actorDe(quien);
      const r = await ejecutar(routerCon({ actorAcceso }).usuarios.crear, {
        nombre: 'Gael Inventado',
        celular: '987 654 328',
        ...extra,
      });
      expect(r).toEqual(creado);
      expect(m.crearUsuario).toHaveBeenCalledWith(DEPS, actorAcceso, {
        nombre: 'Gael Inventado',
        celular: '+51987654328',
        ...extra,
      });
    });
  });

  describe('el resto de las rutas pasan el actor y los datos al caso de uso', () => {
    const fila = {
      id: ID_BETO,
      nombre: 'Beto Inventado',
      rol: 'vendedor',
      tiendaId: T1,
      celular: '+51987654322',
      estado: 'activo',
      tieneContrasena: true,
    };
    const actorAcceso = actorDe(ANA);
    const router = () => routerCon({ actorAcceso, res: { append: vi.fn() } });

    it('listar', async () => {
      m.listarUsuarios.mockResolvedValue([fila] as never);
      await expect(ejecutar(router().usuarios.listar, { tiendaId: T1 })).resolves.toEqual({ usuarios: [fila] });
      expect(m.listarUsuarios).toHaveBeenCalledWith(DEPS, actorAcceso, { tiendaId: T1 });
    });

    it.each([
      ['obtener', m.obtenerUsuario],
      ['suspender', m.suspenderUsuario],
      ['reactivar', m.reactivarUsuario],
      ['eliminar', m.eliminarUsuario],
    ] as const)('%s', async (nombre, caso) => {
      caso.mockResolvedValue(fila as never);
      await expect(ejecutar(router().usuarios[nombre], { id: ID_BETO })).resolves.toEqual({ usuario: fila });
      expect(caso).toHaveBeenCalledWith(DEPS, actorAcceso, ID_BETO);
    });

    it('generarEnlace', async () => {
      m.generarEnlace.mockResolvedValue({ enlace: 'http://localhost:3001/restablecer#xyz' } as never);
      await expect(ejecutar(router().usuarios.generarEnlace, { id: ID_BETO })).resolves.toEqual({
        enlace: 'http://localhost:3001/restablecer#xyz',
      });
      expect(m.generarEnlace).toHaveBeenCalledWith(DEPS, actorAcceso, ID_BETO);
    });

    it('cerrarSesiones', async () => {
      await expect(ejecutar(router().usuarios.cerrarSesiones, { id: ID_BETO })).resolves.toEqual({});
      expect(m.cerrarSesionesDeUsuario).toHaveBeenCalledWith(DEPS, actorAcceso, ID_BETO);
    });

    it('cambiarContrasena y cerrarOtrasSesiones', async () => {
      await expect(
        ejecutar(router().cambiarContrasena, { actual: 'clave-INVENTADA-123', nueva: 'otra-CLAVE-456' }),
      ).resolves.toEqual({});
      expect(m.cambiarContrasena).toHaveBeenCalledWith(DEPS, actorAcceso, {
        actual: 'clave-INVENTADA-123',
        nueva: 'otra-CLAVE-456',
      });
      await expect(ejecutar(router().cerrarOtrasSesiones)).resolves.toEqual({});
      expect(m.cerrarOtrasSesiones).toHaveBeenCalledWith(DEPS, actorAcceso);
    });

    it('restablecer no lleva actor', async () => {
      await expect(ejecutar(routerCon(undefined).restablecer, { token: TOKEN, nueva: 'otra-CLAVE-456' })).resolves.toEqual({});
      expect(m.restablecer).toHaveBeenCalledWith(DEPS, { token: TOKEN, nueva: 'otra-CLAVE-456' });
    });
  });
});
