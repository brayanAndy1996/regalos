// Spec 005 · T19 · Piezas del acceso de la API que la app montada solo roza: cómo sale cada error (CA-19: nunca repite
// la entrada), el límite de cuerpo (H-44), la lectura de la cookie y la verificación de rutas (CA-17). Se prueban
// directamente con peticiones y respuestas de mentira; no usan la base (van como `.pg.test.ts` para correr en
// `cobertura` y en los mutantes). Datos inventados (Ley 29733).
import 'reflect-metadata';
import { HttpException, Logger } from '@nestjs/common';
import { DiscoveryService } from '@nestjs/core';
import { ORPCError } from '@orpc/client';
import type { Request, Response } from 'express';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { leerRutaMontada } from '../src/acceso/acceso.guard.js';
import {
  NOMBRE_COOKIE,
  cookieBorrada,
  cookieDeSesionNueva,
  leerCookieDeSesion,
} from '../src/acceso/cookie.js';
import {
  FiltroDeErrores,
  MENSAJE_ENTRADA,
  MENSAJE_INTERNO,
  aCuerpoDeError,
} from '../src/acceso/filtro-errores.js';
import { interceptorDeErrores } from '../src/acceso/interceptor-orpc.js';
import { LIMITE_CUERPO_BYTES, limiteDeCuerpo } from '../src/acceso/limite-cuerpo.js';
import { verificarAccesoDeLasRutas } from '../src/acceso/verificar-rutas.js';

afterEach(() => {
  vi.restoreAllMocks();
});

const SECRETO = 'celular 987654321 clave-INVENTADA-123';

describe('aCuerpoDeError', () => {
  it('un 400 de validación de oRPC (no definido) sale con el mensaje fijo y nunca con lo que trae', () => {
    const error = new ORPCError('BAD_REQUEST', { status: 400, message: SECRETO, data: { issues: [SECRETO] } });
    expect(aCuerpoDeError(error)).toEqual({ defined: false, code: 'BAD_REQUEST', status: 400, message: MENSAJE_ENTRADA });
  });

  it('un 400 definido en el contrato conserva su mensaje y su marca', () => {
    const error = new ORPCError('BAD_REQUEST', { status: 400, message: 'mensaje propio', defined: true });
    expect(aCuerpoDeError(error)).toEqual({ defined: true, code: 'BAD_REQUEST', status: 400, message: 'mensaje propio' });
  });

  it('un error con nombre del contrato conserva código, estado y mensaje', () => {
    const error = new ORPCError('CREDENCIALES_INVALIDAS', { status: 401, message: 'No pudimos ingresar.', defined: true });
    expect(aCuerpoDeError(error)).toEqual({
      defined: true,
      code: 'CREDENCIALES_INVALIDAS',
      status: 401,
      message: 'No pudimos ingresar.',
    });
  });

  it('un error de oRPC que no es BAD_REQUEST ni está definido conserva su mensaje', () => {
    const error = new ORPCError('UNAUTHORIZED', { status: 401, message: 'sin sesión' });
    expect(aCuerpoDeError(error)).toEqual({ defined: false, code: 'UNAUTHORIZED', status: 401, message: 'sin sesión' });
  });

  it.each([
    ['JSON roto', { type: 'entity.parse.failed', status: 400, message: `Unexpected token en ${SECRETO}` }, 400, 'BAD_REQUEST'],
    ['cuerpo enorme', { type: 'entity.too.large', status: 413, message: 'request entity too large' }, 413, 'PAYLOAD_TOO_LARGE'],
    ['codificación no admitida (statusCode)', { type: 'encoding.unsupported', statusCode: 415 }, 415, 'BAD_REQUEST'],
    ['charset no admitido', { type: 'charset.unsupported', status: 415 }, 415, 'BAD_REQUEST'],
    ['estado 499 se conserva', { type: 'entity.parse.failed', status: 499 }, 499, 'BAD_REQUEST'],
    ['estado 399 vuelve a 400', { type: 'entity.parse.failed', status: 399 }, 400, 'BAD_REQUEST'],
    ['estado 500 vuelve a 400', { type: 'entity.parse.failed', status: 500 }, 400, 'BAD_REQUEST'],
    ['estado en texto vuelve a 400', { type: 'entity.parse.failed', status: '413' }, 400, 'BAD_REQUEST'],
    ['sin estado vuelve a 400', { type: 'entity.parse.failed' }, 400, 'BAD_REQUEST'],
    ['estado en texto y statusCode válido', { type: 'entity.parse.failed', status: 'x', statusCode: 422 }, 422, 'BAD_REQUEST'],
    ['statusCode en texto vuelve a 400', { type: 'entity.parse.failed', statusCode: '422' }, 400, 'BAD_REQUEST'],
  ])('error del lector del cuerpo (%s) sale con el mensaje fijo', (_nombre, exception, estado, code) => {
    expect(aCuerpoDeError(exception)).toEqual({ defined: false, code, status: estado, message: MENSAJE_ENTRADA });
  });

  it.each([
    ['tipo de otro grupo', { type: 'otra.cosa', status: 400 }],
    ['tipo que no es texto', { type: 7, status: 400 }],
    ['sin tipo', { status: 400 }],
    ['un texto', 'entity.parse.failed'],
    ['un número', 400],
    ['null', null],
    ['undefined', undefined],
    ['un error cualquiera', new Error(SECRETO)],
  ])('lo que no es un error conocido (%s) no se traduce', (_nombre, exception) => {
    expect(aCuerpoDeError(exception)).toBeUndefined();
  });

  it('un 404 de Nest sale como NO_ENCONTRADO del contrato, igual que un recurso ajeno', () => {
    const cuerpo = aCuerpoDeError(new HttpException(SECRETO, 404));
    expect(cuerpo).toMatchObject({ defined: true, code: 'NO_ENCONTRADO', status: 404 });
    expect(JSON.stringify(cuerpo)).not.toContain('987654321');
  });

  it('cualquier otra HttpException sale con su estado y el mensaje fijo', () => {
    const cuerpo = aCuerpoDeError(new HttpException(SECRETO, 403));
    expect(cuerpo).toEqual({ defined: false, code: 'BAD_REQUEST', status: 403, message: MENSAJE_ENTRADA });
  });
});

describe('FiltroDeErrores', () => {
  function respuestaDeMentira(headersSent = false) {
    const res = { headersSent, status: vi.fn(), json: vi.fn() };
    res.status.mockReturnValue(res);
    return res;
  }
  const hostDe = (res: unknown) => ({ switchToHttp: () => ({ getResponse: () => res as Response }) }) as never;

  it('un error inesperado responde 500 con el texto fijo, lo registra y no deja salir su mensaje', () => {
    const registro = vi.spyOn(Logger.prototype, 'error').mockImplementation(() => undefined);
    const res = respuestaDeMentira();
    const error = new Error(SECRETO);

    new FiltroDeErrores().catch(error, hostDe(res));

    expect(registro).toHaveBeenCalledWith(error);
    expect((registro.mock.contexts[0] as { context?: string }).context).toBe('ExceptionsHandler');
    expect(res.status).toHaveBeenCalledWith(500);
    expect(res.json).toHaveBeenCalledWith({
      defined: false,
      code: 'INTERNAL_SERVER_ERROR',
      status: 500,
      message: MENSAJE_INTERNO,
    });
    expect(JSON.stringify(res.json.mock.calls)).not.toContain('987654321');
  });

  it('un error conocido responde con su estado y su cuerpo, sin registrarlo como error', () => {
    const registro = vi.spyOn(Logger.prototype, 'error').mockImplementation(() => undefined);
    const res = respuestaDeMentira();

    new FiltroDeErrores().catch({ type: 'entity.too.large', status: 413 }, hostDe(res));

    expect(registro).not.toHaveBeenCalled();
    expect(res.status).toHaveBeenCalledWith(413);
    expect(res.json).toHaveBeenCalledWith({ defined: false, code: 'PAYLOAD_TOO_LARGE', status: 413, message: MENSAJE_ENTRADA });
  });

  it('si la respuesta ya empezó no escribe otra, pero un error inesperado igual se registra', () => {
    const registro = vi.spyOn(Logger.prototype, 'error').mockImplementation(() => undefined);
    const res = respuestaDeMentira(true);

    new FiltroDeErrores().catch(new Error('x'), hostDe(res));

    expect(registro).toHaveBeenCalledTimes(1);
    expect(res.status).not.toHaveBeenCalled();
    expect(res.json).not.toHaveBeenCalled();
  });
});

describe('interceptorDeErrores', () => {
  const correr = (next: () => Promise<unknown>) => interceptorDeErrores()({ next });

  it('lo que sale bien pasa tal cual', async () => {
    const valor = { usuario: { id: 'x' } };
    await expect(correr(() => Promise.resolve(valor))).resolves.toBe(valor);
  });

  it('un 400 de validación sale sin `data` y con el mensaje fijo', async () => {
    const original = new ORPCError('BAD_REQUEST', { status: 400, message: SECRETO, data: { issues: [SECRETO] } });
    const salida = (await correr(() => Promise.reject(original)).catch((e: unknown) => e)) as ORPCError<string, unknown>;
    expect(salida).toBeInstanceOf(ORPCError);
    expect(salida).not.toBe(original);
    expect(salida.code).toBe('BAD_REQUEST');
    expect(salida.status).toBe(400);
    expect(salida.message).toBe(MENSAJE_ENTRADA);
    expect(salida.data).toBeUndefined();
    expect(salida.defined).toBe(false);
  });

  it('un 400 definido en el contrato pasa tal cual', async () => {
    const original = new ORPCError('BAD_REQUEST', { status: 400, message: 'propio', defined: true });
    await expect(correr(() => Promise.reject(original))).rejects.toBe(original);
  });

  it('un 500 de oRPC sin definir se registra con su causa y sale con el texto fijo', async () => {
    const registro = vi.spyOn(Logger.prototype, 'error').mockImplementation(() => undefined);
    const causa = new Error(SECRETO);
    const original = new ORPCError('INTERNAL_SERVER_ERROR', { status: 500, message: SECRETO, cause: causa });
    const salida = (await correr(() => Promise.reject(original)).catch((e: unknown) => e)) as ORPCError<string, unknown>;
    expect(registro).toHaveBeenCalledWith(causa);
    expect(salida.code).toBe('INTERNAL_SERVER_ERROR');
    expect(salida.status).toBe(500);
    expect(salida.message).toBe(MENSAJE_INTERNO);
  });

  it('un 500 de oRPC sin causa se registra él mismo', async () => {
    const registro = vi.spyOn(Logger.prototype, 'error').mockImplementation(() => undefined);
    const original = new ORPCError('INTERNAL_SERVER_ERROR', { status: 500, message: 'sin causa' });
    await correr(() => Promise.reject(original)).catch(() => undefined);
    expect(registro).toHaveBeenCalledWith(original);
  });

  it('un 500 definido en el contrato pasa tal cual y no se registra', async () => {
    const registro = vi.spyOn(Logger.prototype, 'error').mockImplementation(() => undefined);
    const original = new ORPCError('INTERNAL_SERVER_ERROR', { status: 500, message: 'propio', defined: true });
    await expect(correr(() => Promise.reject(original))).rejects.toBe(original);
    expect(registro).not.toHaveBeenCalled();
  });

  it('un error de oRPC de otro tipo pasa tal cual', async () => {
    const original = new ORPCError('UNAUTHORIZED', { status: 401, message: 'sin sesión' });
    await expect(correr(() => Promise.reject(original))).rejects.toBe(original);
  });

  it('un error que no es de oRPC se registra y sale como 500 con el texto fijo, sin su mensaje', async () => {
    const registro = vi.spyOn(Logger.prototype, 'error').mockImplementation(() => undefined);
    const original = new Error(SECRETO);
    const salida = (await correr(() => Promise.reject(original)).catch((e: unknown) => e)) as ORPCError<string, unknown>;
    expect(registro).toHaveBeenCalledWith(original);
    expect((registro.mock.contexts[0] as { context?: string }).context).toBe('ExceptionsHandler');
    expect(salida).toBeInstanceOf(ORPCError);
    expect(salida.code).toBe('INTERNAL_SERVER_ERROR');
    expect(salida.status).toBe(500);
    expect(salida.message).toBe(MENSAJE_INTERNO);
    expect(JSON.stringify(salida)).not.toContain('987654321');
  });
});

describe('limiteDeCuerpo (H-44)', () => {
  function pasar(metodo: string, cabeceras: Record<string, string | undefined>) {
    const res = { status: vi.fn(), json: vi.fn() };
    res.status.mockReturnValue(res);
    const next = vi.fn();
    limiteDeCuerpo({ method: metodo, headers: cabeceras } as unknown as Request, res as unknown as Response, next);
    return { res, next };
  }
  const JSON_ = 'application/json';

  it('el límite es de 100 KB', () => {
    expect(LIMITE_CUERPO_BYTES).toBe(102_400);
  });

  it.each(['GET', 'get', 'HEAD', 'head', 'OPTIONS', 'options'])('%s no mira el cuerpo, aunque declare uno y no sea JSON', (metodo) => {
    const { res, next } = pasar(metodo, { 'content-length': '5000000', 'content-type': 'text/plain' });
    expect(next).toHaveBeenCalledTimes(1);
    expect(res.status).not.toHaveBeenCalled();
  });

  it.each([
    ['sin Content-Length ni Transfer-Encoding', {}],
    ['con Content-Length 0', { 'content-length': '0' }],
    ['con Content-Length « 0 »', { 'content-length': ' 0 ' }],
  ])('POST %s no declara cuerpo: pasa aunque no sea JSON', (_nombre, cabeceras) => {
    const { res, next } = pasar('POST', { 'content-type': 'text/plain', ...cabeceras });
    expect(next).toHaveBeenCalledTimes(1);
    expect(res.status).not.toHaveBeenCalled();
  });

  it.each([
    ['application/json'],
    ['application/json; charset=utf-8'],
    ['APPLICATION/JSON'],
    [' application/json ;charset=utf-8'],
  ])('POST con cuerpo y Content-Type «%s» pasa', (tipo) => {
    const { res, next } = pasar('POST', { 'content-length': '20', 'content-type': tipo });
    expect(next).toHaveBeenCalledTimes(1);
    expect(res.status).not.toHaveBeenCalled();
  });

  it.each([
    ['text/plain'],
    ['application/x-www-form-urlencoded'],
    ['multipart/form-data; boundary=x'],
    ['application/jsonx'],
    ['application/json-patch+json'],
    ['json'],
    [''],
    [undefined],
  ])('POST con cuerpo y Content-Type «%s» → 415 sin leer el cuerpo', (tipo) => {
    const { res, next } = pasar('POST', { 'content-length': '20', 'content-type': tipo });
    expect(next).not.toHaveBeenCalled();
    expect(res.status).toHaveBeenCalledWith(415);
    expect(res.json).toHaveBeenCalledWith({
      defined: false,
      code: 'UNSUPPORTED_MEDIA_TYPE',
      status: 415,
      message: 'El tipo de contenido no es válido.',
    });
  });

  it('un cuerpo justo en el límite pasa; uno byte más → 413', () => {
    const justo = pasar('POST', { 'content-length': String(LIMITE_CUERPO_BYTES), 'content-type': JSON_ });
    expect(justo.next).toHaveBeenCalledTimes(1);

    const pasado = pasar('POST', { 'content-length': String(LIMITE_CUERPO_BYTES + 1), 'content-type': JSON_ });
    expect(pasado.next).not.toHaveBeenCalled();
    expect(pasado.res.status).toHaveBeenCalledWith(413);
    expect(pasado.res.json).toHaveBeenCalledWith({
      defined: false,
      code: 'PAYLOAD_TOO_LARGE',
      status: 413,
      message: 'Los datos enviados son demasiado grandes.',
    });
  });

  it('el tipo se revisa antes que el tamaño', () => {
    const { res } = pasar('POST', { 'content-length': String(LIMITE_CUERPO_BYTES * 10), 'content-type': 'text/plain' });
    expect(res.status).toHaveBeenCalledWith(415);
  });

  it('con Transfer-Encoding y sin Content-Length declara cuerpo: exige JSON y deja el tamaño al parser', () => {
    const bien = pasar('POST', { 'transfer-encoding': 'chunked', 'content-type': JSON_ });
    expect(bien.next).toHaveBeenCalledTimes(1);
    expect(bien.res.status).not.toHaveBeenCalled();

    const mal = pasar('POST', { 'transfer-encoding': 'chunked', 'content-type': 'text/plain' });
    expect(mal.next).not.toHaveBeenCalled();
    expect(mal.res.status).toHaveBeenCalledWith(415);
  });

  it.each(['PUT', 'PATCH', 'DELETE'])('%s con cuerpo grande → 413', (metodo) => {
    const { res } = pasar(metodo, { 'content-length': String(LIMITE_CUERPO_BYTES + 1), 'content-type': JSON_ });
    expect(res.status).toHaveBeenCalledWith(413);
  });
});

describe('cookie de sesión', () => {
  const TOKEN = 'abcdefghijklmnopqrstuvwxyzABCDEFGHIJKLMNOP-_0123456';

  it('la cookie se llama __Host-sesion', () => {
    expect(NOMBRE_COOKIE).toBe('__Host-sesion');
  });

  it.each([
    [`__Host-sesion=${TOKEN}`, TOKEN],
    [`otra=1; __Host-sesion=${TOKEN}; y=2`, TOKEN],
    [`  __Host-sesion = ${TOKEN}  `, TOKEN],
    [`__Host-sesion=a=b==`, 'a=b=='],
    [`__Host-sesion=`, ''],
  ])('lee el valor de «%s»', (cabecera, esperado) => {
    expect(leerCookieDeSesion(cabecera)).toBe(esperado);
  });

  it.each([
    ['sin cabecera', undefined],
    ['vacía', ''],
    ['otras cookies', 'otra=1; y=2'],
    ['un nombre parecido', `__Host-sesionX=${TOKEN}; sesion=${TOKEN}; __Host-sesio=${TOKEN}`],
    ['una parte sin igual', '__Host-sesion'],
    ['una parte sin igual y el nombre con una letra más', '__Host-sesionX'],
    ['una parte sin igual, tras otra cookie', `otra=1; __Host-sesion${TOKEN.slice(0, 1)}`],
    ['repetida con el mismo valor', `__Host-sesion=${TOKEN}; __Host-sesion=${TOKEN}`],
    ['repetida con otro valor', `__Host-sesion=${TOKEN}; __Host-sesion=otro`],
  ])('%s → undefined', (_nombre, cabecera) => {
    expect(leerCookieDeSesion(cabecera)).toBeUndefined();
  });

  it('una cabecera de 8192 caracteres se lee; una de 8193 se descarta', () => {
    const base = `__Host-sesion=${TOKEN}; relleno=`;
    const justo = base + 'x'.repeat(8192 - base.length);
    expect(justo.length).toBe(8192);
    expect(leerCookieDeSesion(justo)).toBe(TOKEN);
    expect(leerCookieDeSesion(justo + 'x')).toBeUndefined();
  });

  it('la cookie nueva lleva Max-Age, Path=/, HttpOnly, Secure y SameSite=Lax, sin Domain', () => {
    expect(cookieDeSesionNueva(TOKEN, 3600)).toBe(
      `__Host-sesion=${TOKEN}; Max-Age=3600; Path=/; HttpOnly; Secure; SameSite=Lax`,
    );
    expect(cookieDeSesionNueva(TOKEN, 3600)).not.toMatch(/domain/i);
  });

  it('un Max-Age negativo se guarda como 0; el 0 se conserva', () => {
    expect(cookieDeSesionNueva(TOKEN, -5)).toContain('Max-Age=0;');
    expect(cookieDeSesionNueva(TOKEN, 0)).toContain('Max-Age=0;');
    expect(cookieDeSesionNueva(TOKEN, 1)).toContain('Max-Age=1;');
  });

  it('la cookie borrada va vacía, con Max-Age=0 y los mismos atributos', () => {
    expect(cookieBorrada()).toBe('__Host-sesion=; Max-Age=0; Path=/; HttpOnly; Secure; SameSite=Lax');
  });
});

describe('leerRutaMontada y verificarAccesoDeLasRutas (CA-17)', () => {
  const procedimiento = (def: unknown) => ({ '~orpc': def });

  it('lee método, ruta y acceso declarados', async () => {
    const montado = procedimiento({ route: { method: 'POST', path: '/x/{id}' }, meta: { acceso: ['dueno'] } });
    await expect(leerRutaMontada(() => montado, {})).resolves.toEqual({ metodo: 'POST', ruta: '/x/{id}', acceso: ['dueno'] });
    const publico = procedimiento({ route: { method: 'GET', path: '/salud' }, meta: { acceso: 'publico' } });
    await expect(leerRutaMontada(() => Promise.resolve(publico), {})).resolves.toMatchObject({ acceso: 'publico' });
  });

  it('sin método usa GET; sin ruta, «?»; sin meta, no hay acceso declarado', async () => {
    await expect(leerRutaMontada(() => procedimiento({}), {})).resolves.toEqual({ metodo: 'GET', ruta: '?', acceso: undefined });
    await expect(leerRutaMontada(() => ({}), {})).resolves.toEqual({ metodo: 'GET', ruta: '?', acceso: undefined });
    await expect(leerRutaMontada(() => procedimiento({ route: { path: '/p' }, meta: {} }), {})).resolves.toEqual({
      metodo: 'GET',
      ruta: '/p',
      acceso: undefined,
    });
  });

  it('el manejador se llama sin argumentos', async () => {
    let recibidos: unknown[] | undefined;
    const manejador = (...args: unknown[]) => {
      recibidos = args;
      return procedimiento({});
    };
    await leerRutaMontada(manejador, {});
    expect(recibidos).toEqual([]);
  });

  it('el manejador se llama con el controlador como `this`', async () => {
    const controlador = { propio: procedimiento({ route: { method: 'PUT', path: '/propio' }, meta: { acceso: 'publico' } }) };
    const manejador = function (this: typeof controlador) {
      return this.propio;
    };
    await expect(leerRutaMontada(manejador as never, controlador)).resolves.toMatchObject({ metodo: 'PUT', ruta: '/propio' });
  });

  /** Marca un método como ruta HTTP de Nest (`path` y `method`) y devuelve el controlador que lo tiene. */
  function controladorCon(metodos: Record<string, unknown>, marcar = true): object {
    class Base {}
    for (const [nombre, montado] of Object.entries(metodos)) {
      const f = function () {
        return montado;
      };
      if (marcar) {
        Reflect.defineMetadata('path', '/' + nombre, f);
        Reflect.defineMetadata('method', 0, f);
      }
      Object.defineProperty(Base.prototype, nombre, { value: f });
    }
    class Hijo extends Base {}
    return new Hijo();
  }

  const appCon = (...instancias: unknown[]) =>
    ({
      get: (tipo: unknown) => {
        expect(tipo).toBe(DiscoveryService);
        return { getControllers: () => instancias.map((instance) => ({ instance })) };
      },
    }) as never;

  it('con todas las rutas declaradas no falla (aunque haya controladores sin instancia o métodos que no son rutas)', async () => {
    const declarada = procedimiento({ route: { method: 'GET', path: '/a' }, meta: { acceso: 'publico' } });
    const sinRuta = controladorCon({ otro: procedimiento({}) }, false);
    await expect(
      verificarAccesoDeLasRutas(appCon(controladorCon({ a: declarada }), sinRuta, undefined, null, 'texto')),
    ).resolves.toBeUndefined();
  });

  it('una ruta sin declarar impide arrancar y el error nombra el método y la ruta (también las heredadas)', async () => {
    const declarada = procedimiento({ route: { method: 'GET', path: '/a' }, meta: { acceso: 'publico' } });
    const sin1 = procedimiento({ route: { method: 'POST', path: '/uno' } });
    const sin2 = procedimiento({ route: { path: '/dos' }, meta: {} });
    const error = await verificarAccesoDeLasRutas(appCon(controladorCon({ a: declarada, uno: sin1, dos: sin2 }))).then(
      () => undefined,
      (e: unknown) => e as Error,
    );
    expect(error).toBeInstanceOf(Error);
    expect(error?.message).toBe(
      'Rutas montadas sin declarar su acceso en el contrato (publico o roles): POST /uno, GET /dos',
    );
  });

  it('un controlador sin prototipo, o con propiedades que no son funciones, no tiene rutas y no rompe', async () => {
    class ConDatos {}
    for (const [nombre, valor] of Object.entries({ texto: 'hola', numero: 5, objeto: {}, nulo: null, indefinido: undefined })) {
      Object.defineProperty(ConDatos.prototype, nombre, { value: valor });
    }
    await expect(verificarAccesoDeLasRutas(appCon(Object.create(null), new ConDatos()))).resolves.toBeUndefined();
  });

  it('la cadena de prototipos se recorre solo hasta Object.prototype (lo de ahí no es una ruta del controlador)', async () => {
    const marcado = Object.prototype.toString;
    Reflect.defineMetadata('path', '/ajena', marcado);
    Reflect.defineMetadata('method', 0, marcado);
    try {
      await expect(verificarAccesoDeLasRutas(appCon(controladorCon({})))).resolves.toBeUndefined();
    } finally {
      Reflect.deleteMetadata('path', marcado);
      Reflect.deleteMetadata('method', marcado);
    }
  });

  it('un método con solo `path` o solo `method` de Nest no cuenta como ruta', async () => {
    class Parcial {}
    const soloPath = function () {
      return procedimiento({});
    };
    Reflect.defineMetadata('path', '/p', soloPath);
    Object.defineProperty(Parcial.prototype, 'soloPath', { value: soloPath });
    const soloMetodo = function () {
      return procedimiento({});
    };
    Reflect.defineMetadata('method', 0, soloMetodo);
    Object.defineProperty(Parcial.prototype, 'soloMetodo', { value: soloMetodo });
    await expect(verificarAccesoDeLasRutas(appCon(new Parcial()))).resolves.toBeUndefined();
  });
});
