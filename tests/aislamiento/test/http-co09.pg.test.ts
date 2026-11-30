// Spec 005 · T8 · CO-09 por HTTP (CA-16) y recorrido de todas las rutas del contrato (CA-17) contra el binario real
// de la API (`dist/main.js`) y Postgres real. Carla (dueña de T2) y las cuentas ajenas no pueden ver ni tocar a
// Ana, Beto ni a la plataforma: 404 `NO_ENCONTRADO` idéntico al de un id inexistente, y nada cambia.
// El arnés recorre el contrato (no una lista a mano): una ruta nueva con identificador exige actualizar esta prueba.
// Datos inventados de la spec (Ley 29733).
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import {
  ANA,
  BETO,
  CARLA,
  DANTE,
  ELSA,
  FITO,
  RUTAS_DEL_CONTRATO,
  T1,
  T2,
  USUARIO_INEXISTENTE,
  instantanea,
  ingresar,
  levantarApi,
  limpiarAcceso,
  pedir,
  prepararAcceso,
  type Api,
  type Instantanea,
  type Respuesta,
  type RutaDelContrato,
  type UsuarioDePrueba,
} from './http-apoyo.js';
import { hayBase } from './apoyo.js';

const conBase = await hayBase();

const RUTAS_CON_ID = RUTAS_DEL_CONTRATO.filter((r) => r.ruta.includes('{id}'));
const GESTION = RUTAS_DEL_CONTRATO.filter((r) => r.nombre.startsWith('acceso.usuarios.'));

/** Cuerpo de error con nombre de la API: `{ defined, code, status, message, data }`. */
function codigoDe(r: Respuesta): unknown {
  return (r.cuerpo as { code?: unknown } | undefined)?.code;
}

function rutaConId(ruta: RutaDelContrato, id: string): string {
  return ruta.ruta.replace('{id}', id);
}

describe.skipIf(!conBase)('005 · CO-09 por HTTP y rutas del contrato (CA-16, CA-17)', () => {
  let api: Api;
  let cookies: { ana: string; beto: string; carla: string; dante: string; elsa: string; fito: string };
  let antes: Instantanea;

  beforeAll(async () => {
    await prepararAcceso();
    api = await levantarApi();
    cookies = {
      ana: await ingresar(api, ANA),
      beto: await ingresar(api, BETO),
      carla: await ingresar(api, CARLA),
      dante: await ingresar(api, DANTE),
      elsa: await ingresar(api, ELSA),
      fito: await ingresar(api, FITO),
    };
    antes = await instantanea();
  }, 600_000);

  afterAll(async () => {
    await api?.detener();
    await limpiarAcceso();
  });

  // ── El arnés cubre todo lo que el contrato declara ──────────────────────────────────────────────────────────
  describe('inventario del contrato', () => {
    it('hay seis rutas con {id} en el path: obtener, suspender, reactivar, eliminar, generarEnlace y cerrarSesiones', () => {
      expect(RUTAS_CON_ID.map((r) => r.nombre).sort()).toEqual(
        [
          'acceso.usuarios.cerrarSesiones',
          'acceso.usuarios.eliminar',
          'acceso.usuarios.generarEnlace',
          'acceso.usuarios.obtener',
          'acceso.usuarios.reactivar',
          'acceso.usuarios.suspender',
        ].sort(),
      );
    });

    it('toda ruta con un campo identificador (id o *Id) en la entrada está cubierta por una de las pruebas de abajo', () => {
      const conIdentificador = RUTAS_DEL_CONTRATO.filter((r) => r.campos.some((c) => c === 'id' || /Id$/.test(c)));
      const cubiertas = new Set([...RUTAS_CON_ID.map((r) => r.nombre), 'acceso.usuarios.listar', 'acceso.usuarios.crear']);
      expect(
        conIdentificador.filter((r) => !cubiertas.has(r.nombre)).map((r) => r.nombre),
        'una ruta nueva con identificador necesita su caso de CO-09 por HTTP',
      ).toEqual([]);
    });
  });

  // ── Control positivo: la ruta funciona para quien le toca (si no, un 404 no probaría nada) ───────────────────
  describe('control positivo', () => {
    it('Ana obtiene a su vendedor Beto; Dante obtiene a Beto y a Carla', async () => {
      const ana = await pedir(api, 'GET', `/acceso/usuarios/${BETO.id}`, { cookie: cookies.ana });
      expect(ana.estado, ana.texto).toBe(200);
      expect(ana.cuerpo).toMatchObject({ usuario: { id: BETO.id, nombre: BETO.nombre, rol: 'vendedor', tiendaId: T1.id } });
      const dante = await pedir(api, 'GET', `/acceso/usuarios/${CARLA.id}`, { cookie: cookies.dante });
      expect(dante.estado, dante.texto).toBe(200);
      expect(dante.cuerpo).toMatchObject({ usuario: { id: CARLA.id, tiendaId: T2.id } });
    });

    it('Carla obtiene su propia ficha', async () => {
      const r = await pedir(api, 'GET', `/acceso/usuarios/${CARLA.id}`, { cookie: cookies.carla });
      expect(r.estado, r.texto).toBe(200);
      expect(r.cuerpo).toMatchObject({ usuario: { id: CARLA.id, tiendaId: T2.id } });
    });
  });

  // ── CA-16: cada ruta con {id}, con una cuenta de otra tienda ────────────────────────────────────────────────
  describe.each([
    ['Carla (T2)', () => cookies.carla, [BETO, ANA, DANTE]],
    ['Ana (T1)', () => cookies.ana, [CARLA, DANTE]],
  ] as const)('%s con ids ajenos', (_quien, cookieDe, ajenos) => {
    describe.each(RUTAS_CON_ID.map((r) => [r.nombre, r] as const))('%s', (_nombre, ruta) => {
      it.each(ajenos.map((a: UsuarioDePrueba) => [a.nombre, a] as const))('id de %s → 404 NO_ENCONTRADO igual al de un id inexistente', async (_n, ajeno) => {
        const inexistente = await pedir(api, ruta.metodo, rutaConId(ruta, USUARIO_INEXISTENTE), { cookie: cookieDe() });
        const ajena = await pedir(api, ruta.metodo, rutaConId(ruta, ajeno.id), { cookie: cookieDe() });

        expect(inexistente.estado, `el id inexistente: ${inexistente.texto}`).toBe(404);
        expect(codigoDe(inexistente)).toBe('NO_ENCONTRADO');
        // Mismo estado, mismo cuerpo, sin cookie nueva: no se distingue «ajeno» de «no existe».
        expect(ajena.estado).toBe(inexistente.estado);
        expect(ajena.cuerpo).toEqual(inexistente.cuerpo);
        expect(ajena.cookies).toEqual(inexistente.cookies);
        // El cuerpo no nombra a la persona ni a su tienda ni su celular.
        for (const dato of [ajeno.id, ajeno.nombre, ajeno.celular, ajeno.celularNormalizado, T1.id, T2.id, T1.nombre, T2.nombre]) {
          expect(ajena.texto, `el cuerpo repite «${dato}»`).not.toContain(dato);
        }
      });
    });
  });

  it('después de todo lo anterior, ninguna cuenta, sesión ni enlace cambió (Beto, Ana y la plataforma intactos)', async () => {
    const despues = await instantanea();
    expect(despues).toEqual(antes);
    expect(despues.enlaces).toBe(0);
    for (const quien of [ANA, BETO, CARLA, DANTE, ELSA, FITO]) {
      expect(despues.sesionesPorUsuario[quien.id], `sesiones de ${quien.nombre}`).toBe(1);
    }
  });

  it('las sesiones de Ana, Beto y Carla siguen sirviendo', async () => {
    for (const cookie of [cookies.ana, cookies.beto, cookies.carla]) {
      const r = await pedir(api, 'GET', '/acceso/sesion', { cookie });
      expect(r.estado, r.texto).toBe(200);
    }
  });

  // ── listar y crear: el identificador de la tienda viaja en la entrada ───────────────────────────────────────
  describe('listar y crear (tiendaId en la entrada)', () => {
    it('Carla lista solo T2: ni Ana, ni Beto, ni la plataforma', async () => {
      const r = await pedir(api, 'GET', '/acceso/usuarios', { cookie: cookies.carla });
      expect(r.estado, r.texto).toBe(200);
      const usuarios = (r.cuerpo as { usuarios: { id: string; tiendaId: string | null }[] }).usuarios;
      expect(usuarios.map((u) => u.id)).toEqual([CARLA.id]);
      for (const dato of [ANA.nombre, BETO.nombre, DANTE.nombre, ELSA.nombre, FITO.nombre, ANA.celularNormalizado, T1.id]) {
        expect(r.texto).not.toContain(dato);
      }
    });

    it('Ana lista solo T1 (ella y Beto); Dante, a todos (control positivo)', async () => {
      const ana = await pedir(api, 'GET', '/acceso/usuarios', { cookie: cookies.ana });
      expect(ana.estado, ana.texto).toBe(200);
      const idsAna = (ana.cuerpo as { usuarios: { id: string }[] }).usuarios.map((u) => u.id).sort();
      expect(idsAna).toEqual([ANA.id, BETO.id].sort());
      expect(ana.texto).not.toContain(CARLA.nombre);

      const dante = await pedir(api, 'GET', '/acceso/usuarios', { cookie: cookies.dante });
      expect(dante.estado, dante.texto).toBe(200);
      const idsDante = (dante.cuerpo as { usuarios: { id: string }[] }).usuarios.map((u) => u.id).sort();
      expect(idsDante).toEqual([ANA.id, BETO.id, CARLA.id, DANTE.id, ELSA.id, FITO.id].sort());
    });

    it.each([
      ['la de otra tienda', T1.id],
      ['la suya', T2.id],
    ])('Carla manda tiendaId de %s → 403 PROHIBIDO, sin datos', async (_cual, tiendaId) => {
      const r = await pedir(api, 'GET', '/acceso/usuarios', { cookie: cookies.carla, consulta: { tiendaId } });
      expect(r.estado, r.texto).toBe(403);
      expect(codigoDe(r)).toBe('PROHIBIDO');
      for (const dato of [ANA.nombre, BETO.nombre, ANA.celularNormalizado]) expect(r.texto).not.toContain(dato);
    });

    it('Carla crea un vendedor con tiendaId de T1 → 403 PROHIBIDO y T1 no cambia', async () => {
      const r = await pedir(api, 'POST', '/acceso/usuarios', {
        cookie: cookies.carla,
        cuerpo: { nombre: 'Gina Inventada', celular: '987654397', rol: 'vendedor', tiendaId: T1.id },
      });
      expect(r.estado, r.texto).toBe(403);
      expect(codigoDe(r)).toBe('PROHIBIDO');
      expect(await instantanea()).toEqual(antes);
    });
  });

  // ── CA-17 por el binario: cada ruta del contrato, con y sin sesión ─────────────────────────────────────────
  describe('recorrido de todas las rutas del contrato (CA-17, build y arranque)', () => {
    const NO_PUBLICAS = RUTAS_DEL_CONTRATO.filter((r) => r.acceso !== 'publico');

    it('el contrato tiene rutas públicas y no públicas, y ninguna sin declaración de acceso', () => {
      expect(RUTAS_DEL_CONTRATO.filter((r) => r.acceso === undefined).map((r) => r.nombre)).toEqual([]);
      expect(NO_PUBLICAS.length).toBeGreaterThan(10);
    });

    it('salud, pública, responde 200 sin sesión', async () => {
      const r = await pedir(api, 'GET', '/salud');
      expect(r.estado, r.texto).toBe(200);
      expect(r.cuerpo).toEqual({ estado: 'ok', base: 'ok' });
    });

    it.each(NO_PUBLICAS.map((r) => [r.nombre, r] as const))('%s sin sesión → 401 NO_AUTENTICADO', async (_n, ruta) => {
      const r = await pedir(api, ruta.metodo, rutaConId(ruta, BETO.id));
      expect(r.estado, r.texto).toBe(401);
      expect(codigoDe(r)).toBe('NO_AUTENTICADO');
    });

    it.each(NO_PUBLICAS.map((r) => [r.nombre, r] as const))('%s con una cookie inventada → 401 y la respuesta borra la cookie', async (_n, ruta) => {
      const r = await pedir(api, ruta.metodo, rutaConId(ruta, BETO.id), { cookie: `__Host-sesion=${'A'.repeat(43)}` });
      expect(r.estado, r.texto).toBe(401);
      expect(codigoDe(r)).toBe('NO_AUTENTICADO');
      expect(r.cookies.some((c) => /^__Host-sesion=;/.test(c) && /Max-Age=0/i.test(c)), r.cookies.join(' | ')).toBe(true);
    });

    it('los 401 de todas las rutas tienen el mismo cuerpo', async () => {
      const cuerpos = new Set<string>();
      for (const ruta of NO_PUBLICAS) cuerpos.add((await pedir(api, ruta.metodo, rutaConId(ruta, BETO.id))).texto);
      expect(cuerpos.size).toBe(1);
    });

    describe.each([
      ['Beto (vendedor)', () => cookies.beto],
      ['Elsa (operador)', () => cookies.elsa],
      ['Fito (repartidor)', () => cookies.fito],
    ])('%s en las rutas de usuarios', (_quien, cookieDe) => {
      it.each(GESTION.map((r) => [r.nombre, r] as const))('%s → 403 PROHIBIDO y nada cambia', async (_n, ruta) => {
        const r = await pedir(api, ruta.metodo, rutaConId(ruta, CARLA.id), {
          cookie: cookieDe(),
          cuerpo: { nombre: 'Ines Inventada', celular: '987654395', rol: 'vendedor', tiendaId: T2.id },
        });
        expect(r.estado, r.texto).toBe(403);
        expect(codigoDe(r)).toBe('PROHIBIDO');
      });

      it('la foto de las cuentas sigue igual', async () => {
        expect(await instantanea()).toEqual(antes);
      });
    });

    it('un rol de plataforma (Dante) sí llega a las rutas de usuarios; un POST con otro Origin no', async () => {
      const bien = await pedir(api, 'GET', '/acceso/usuarios', { cookie: cookies.dante });
      expect(bien.estado, bien.texto).toBe(200);
      const mal = await pedir(api, 'POST', `/acceso/usuarios/${BETO.id}/suspender`, {
        cookie: cookies.dante,
        origin: 'https://ataque.example',
      });
      expect(mal.estado, mal.texto).toBe(403);
      expect(codigoDe(mal)).toBe('PROHIBIDO');
      const sinOrigin = await pedir(api, 'POST', `/acceso/usuarios/${BETO.id}/suspender`, { cookie: cookies.dante, origin: null });
      expect(sinOrigin.estado, sinOrigin.texto).toBe(403);
      expect(await instantanea()).toEqual(antes);
    });
  });

  // Va al final: crea y retira una cuenta, así que la foto de `antes` ya no vale después.
  describe('alta dentro de la propia tienda', () => {
    it('Carla crea un vendedor sin tiendaId: la tienda sale de su sesión (T2), nunca T1', async () => {
      const r = await pedir(api, 'POST', '/acceso/usuarios', {
        cookie: cookies.carla,
        cuerpo: { nombre: 'Hugo Inventado', celular: '987654396', rol: 'vendedor' },
      });
      expect(r.estado, r.texto).toBe(200);
      expect((r.cuerpo as { usuario: { tiendaId: string } }).usuario.tiendaId).toBe(T2.id);
      // Se retira lo creado: la base queda sin cuentas de más.
      const nuevo = (r.cuerpo as { usuario: { id: string } }).usuario.id;
      const eliminado = await pedir(api, 'POST', `/acceso/usuarios/${nuevo}/eliminar`, { cookie: cookies.carla });
      expect(eliminado.estado, eliminado.texto).toBe(200);
    });
  });
});
