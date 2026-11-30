// Spec 005 · T7 · Ingreso y cookie por HTTP con la app montada (CA-1, CA-4, CA-5, CA-8).
// Datos inventados (Ley 29733). Contra Postgres real; en rojo hasta T10 a T12.
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import {
  ANA,
  BETO,
  CLAVE,
  Cliente,
  T1,
  atributosDe,
  borraLaCookie,
  codigoDe,
  consultar,
  contarSesiones,
  cookieDeSesion,
  hayBase,
  limpiarAcceso,
  montarApp,
  pedir,
  prepararBase,
  sembrarAcceso,
  sha256,
  tokenDe,
  type AppDePrueba,
} from './apoyo.js';

const conBase = await hayBase();

describe.skipIf(!conBase)('acceso por HTTP · ingreso, cookie y salida', () => {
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

  describe('CA-1: ingresar', () => {
    it.each(['987 654 321', '+51987654321', '51 987-654-321'])('Ana con «%s» → 200 con su usuario y la cookie __Host-sesion', async (escrito) => {
      const r = await api.ingresar(escrito, CLAVE);

      expect(r.status, r.resumen).toBe(200);
      expect(r.json).toEqual({ usuario: { id: ANA.id, nombre: 'Ana Inventada', rol: 'dueno', tiendaId: T1.id } });
      const linea = cookieDeSesion(r);
      expect(linea, `falta __Host-sesion: ${r.resumen}`).toBeDefined();
      const a = atributosDe(linea!);
      expect(a.has('httponly')).toBe(true);
      expect(a.has('secure')).toBe(true);
      expect(a.get('samesite')?.toLowerCase()).toBe('lax');
      expect(a.get('path')).toBe('/');
      expect(a.has('domain'), 'una cookie __Host- no lleva Domain').toBe(false);
    });

    it('el token son 43 caracteres base64url y la cookie dura hasta vence_en (90 días del ingreso)', async () => {
      const r = await api.ingresar('987654321', CLAVE);
      const token = tokenDe(r);

      expect(token).toMatch(/^[A-Za-z0-9_-]{43}$/);
      expect(atributosDe(cookieDeSesion(r)!).get('max-age')).toBe(String(90 * 24 * 3600));
    });

    it('el token no aparece en el cuerpo ni en ningún otro encabezado', async () => {
      const r = await api.ingresar('987654321', CLAVE);
      const token = tokenDe(r);

      expect(r.texto).not.toContain(token);
      for (const [nombre, valor] of r.cabeceras.entries()) {
        if (nombre.toLowerCase() === 'set-cookie') continue;
        expect(valor, `encabezado ${nombre}`).not.toContain(token);
      }
      expect(r.cookies.filter((c) => c.includes(token))).toHaveLength(1);
    });

    it('dos ingresos dan dos tokens distintos y ambos sirven', async () => {
      const t1 = await api.ingresarYObtenerToken(ANA);
      const t2 = await api.ingresarYObtenerToken(ANA);

      expect(t1).not.toBe(t2);
      for (const t of [t1, t2]) {
        const r = await api.sesion(t);
        expect(r.status, r.resumen).toBe(200);
        expect(r.json.usuario.id).toBe(ANA.id);
      }
      expect(await contarSesiones(ANA.id)).toBe(2);
    });
  });

  describe('CA-4: la base solo guarda el SHA-256', () => {
    it('sesiones.token_hash = SHA-256 del token y ninguna columna de ninguna tabla contiene el token', async () => {
      const token = await api.ingresarYObtenerToken(ANA);

      const filas = await consultar<{ token_hash: Buffer }>('SELECT token_hash FROM public.sesiones WHERE usuario_id = $1', [ANA.id]);
      expect(filas).toHaveLength(1);
      expect(Buffer.compare(filas[0]!.token_hash, sha256(token))).toBe(0);
      for (const tabla of ['usuarios', 'sesiones', 'intentos_ingreso', 'enlaces_acceso']) {
        const todo = await consultar<{ t: string }>(`SELECT t::text AS t FROM public.${tabla} t`);
        for (const fila of todo) expect(fila.t, `tabla ${tabla}`).not.toContain(token);
      }
    });

    it('mandar como cookie el valor guardado (hash en base64url, base64 o hex) → 401', async () => {
      await api.ingresarYObtenerToken(ANA);
      const guardado = (await consultar<{ token_hash: Buffer }>('SELECT token_hash FROM public.sesiones'))[0]!.token_hash;

      for (const valor of [guardado.toString('base64url'), guardado.toString('base64'), guardado.toString('hex')]) {
        const r = await api.sesion(valor);
        expect(r.status, `cookie ${valor}: ${r.resumen}`).toBe(401);
        expect(codigoDe(r)).toBe('NO_AUTENTICADO');
      }
    });
  });

  describe('CA-5: sesion', () => {
    it('con cookie válida → 200 con el usuario', async () => {
      const token = await api.ingresarYObtenerToken(BETO);
      const r = await api.sesion(token);

      expect(r.status, r.resumen).toBe(200);
      expect(r.json).toEqual({ usuario: { id: BETO.id, nombre: 'Beto Inventado', rol: 'vendedor', tiendaId: T1.id } });
    });

    it('sin cookie, con un carácter cambiado, con otro formato o con una cookie enorme → 401 NO_AUTENTICADO idéntico, y borra la cookie', async () => {
      const token = await api.ingresarYObtenerToken(ANA);
      const cambiado = `${token.slice(0, -1)}${token.endsWith('A') ? 'B' : 'A'}`;
      const variantes: (string | undefined)[] = [
        undefined,
        cambiado,
        '',
        'abc',
        token.slice(0, 42),
        `${token}A`,
        `${token}=`,
        token.replace(/[A-Za-z]/, '*'),
        'x'.repeat(5_000),
      ];

      const cuerpos = new Set<string>();
      for (const v of variantes) {
        const r = await api.sesion(v);
        expect(r.status, `cookie «${v?.slice(0, 20)}»: ${r.resumen}`).toBe(401);
        expect(codigoDe(r)).toBe('NO_AUTENTICADO');
        expect(borraLaCookie(r), `no borra la cookie: ${r.cookies.join(' | ')}`).toBe(true);
        cuerpos.add(r.texto);
      }
      expect(cuerpos.size, 'el cuerpo del 401 debe ser idéntico').toBe(1);
    });

    it('dos cookies __Host-sesion en la misma petición → 401 aunque una sea válida', async () => {
      const token = await api.ingresarYObtenerToken(ANA);
      const r = await pedir(p.base, 'GET', '/acceso/sesion', { cookieCruda: `__Host-sesion=${token}; __Host-sesion=${token}` });

      expect(r.status, r.resumen).toBe(401);
      expect(codigoDe(r)).toBe('NO_AUTENTICADO');
    });

    it('tras salir el token da 401 NO_AUTENTICADO', async () => {
      const token = await api.ingresarYObtenerToken(ANA);
      expect((await api.post('/salir', { token })).status).toBe(200);

      const r = await api.sesion(token);
      expect(r.status, r.resumen).toBe(401);
      expect(codigoDe(r)).toBe('NO_AUTENTICADO');
      expect(borraLaCookie(r)).toBe(true);
    });
  });

  describe('CA-8: salir y cerrarOtrasSesiones', () => {
    it('salir borra esa sesión y la cookie; las otras sesiones de Ana siguen', async () => {
      const a = await api.ingresarYObtenerToken(ANA);
      const b = await api.ingresarYObtenerToken(ANA);

      const r = await api.post('/salir', { token: a });

      expect(r.status, r.resumen).toBe(200);
      expect(r.json).toEqual({});
      expect(borraLaCookie(r), `salir debe borrar la cookie: ${r.cookies.join(' | ')}`).toBe(true);
      expect(await contarSesiones(ANA.id)).toBe(1);
      expect((await api.sesion(a)).status).toBe(401);
      expect((await api.sesion(b)).status).toBe(200);
    });

    it('cerrarOtrasSesiones deja solo la actual', async () => {
      const a = await api.ingresarYObtenerToken(ANA);
      const b = await api.ingresarYObtenerToken(ANA);
      const c = await api.ingresarYObtenerToken(ANA);
      const otraPersona = await api.ingresarYObtenerToken(BETO);

      const r = await api.post('/sesiones/cerrar-otras', { token: b });

      expect(r.status, r.resumen).toBe(200);
      expect(r.json).toEqual({});
      expect(await contarSesiones(ANA.id)).toBe(1);
      expect((await api.sesion(b)).status).toBe(200);
      expect((await api.sesion(a)).status).toBe(401);
      expect((await api.sesion(c)).status).toBe(401);
      expect((await api.sesion(otraPersona)).status, 'las sesiones de otra persona no se tocan').toBe(200);
    });

    it('salir sin sesión → 401 NO_AUTENTICADO', async () => {
      const r = await api.post('/salir');

      expect(r.status, r.resumen).toBe(401);
      expect(codigoDe(r)).toBe('NO_AUTENTICADO');
    });
  });
});
