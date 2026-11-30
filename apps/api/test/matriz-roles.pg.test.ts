// Spec 005 · T7 · CA-15 (RF-006, PA-4): cada rol × cada ruta según la matriz del spec, por HTTP.
// Lo no permitido → 403 PROHIBIDO. Los roles de tienda no eligen la tienda. Datos inventados (Ley 29733).
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import {
  ANA,
  BETO,
  CARLA,
  CLAVE,
  CLAVE_NUEVA,
  Cliente,
  DANTE,
  ELSA,
  FITO,
  INEXISTENTE,
  T1,
  T2,
  codigoDe,
  consultar,
  estadoDe,
  hayBase,
  limpiarAcceso,
  montarApp,
  prepararBase,
  sembrarAcceso,
  type AppDePrueba,
  type Respuesta,
  type RolUsuario,
  type UsuarioDePrueba,
} from './apoyo.js';

const conBase = await hayBase();

const ACTORES: Readonly<Record<RolUsuario, UsuarioDePrueba>> = {
  dueno: ANA,
  vendedor: BETO,
  administrador: DANTE,
  operador: ELSA,
  repartidor: FITO,
};
const ROLES = Object.keys(ACTORES) as RolUsuario[];
const CELULAR_NUEVO = '987654330';

interface Ruta {
  readonly nombre: string;
  readonly roles: readonly RolUsuario[];
  /** Deja la base lista para que el caso permitido sea posible (p. ej. liberar el cupo o suspender al objetivo). */
  readonly preparar?: (rol: RolUsuario) => Promise<void>;
  readonly llamar: (api: Cliente, token: string, rol: RolUsuario) => Promise<Respuesta>;
  readonly verificar?: (r: Respuesta, rol: RolUsuario) => void;
}

/** A quién suspende `preparar` y reactiva `llamar` en `usuarios.reactivar`: nunca al propio actor. */
function objetivoDeReactivar(rol: RolUsuario): UsuarioDePrueba {
  return rol === 'vendedor' ? ANA : BETO;
}

const TODOS = ROLES;
const GESTORES: readonly RolUsuario[] = ['dueno', 'administrador'];

const RUTAS: readonly Ruta[] = [
  { nombre: 'sesion', roles: TODOS, llamar: (api, t) => api.sesion(t) },
  { nombre: 'salir', roles: TODOS, llamar: (api, t) => api.post('/salir', { token: t }) },
  {
    nombre: 'cambiarContrasena',
    roles: TODOS,
    llamar: (api, t) => api.post('/contrasena', { token: t, cuerpo: { actual: CLAVE, nueva: CLAVE_NUEVA } }),
  },
  { nombre: 'cerrarOtrasSesiones', roles: TODOS, llamar: (api, t) => api.post('/sesiones/cerrar-otras', { token: t }) },
  {
    nombre: 'usuarios.listar',
    roles: GESTORES,
    llamar: (api, t) => api.listar(t),
    verificar: (r, rol) => {
      const ids = (r.json.usuarios as { id: string }[]).map((u) => u.id).sort();
      if (rol === 'dueno') expect(ids, 'el dueño ve solo su tienda').toEqual([ANA.id, BETO.id].sort());
      else expect(ids, 'el administrador ve a todos').toHaveLength(6);
    },
  },
  {
    nombre: 'usuarios.obtener',
    roles: GESTORES,
    llamar: (api, t) => api.get(`/usuarios/${BETO.id}`, { token: t }),
    verificar: (r) => expect(r.json.usuario).toMatchObject({ id: BETO.id, rol: 'vendedor', tiendaId: T1.id, estado: 'activo' }),
  },
  {
    nombre: 'usuarios.crear',
    roles: GESTORES,
    // El cupo de T1 está lleno por Beto: para el caso permitido del dueño se libera.
    preparar: async (rol) => {
      if (rol === 'dueno') await consultar("UPDATE public.usuarios SET estado = 'eliminado' WHERE id = $1", [BETO.id]);
    },
    llamar: (api, t, rol) =>
      api.post('/usuarios', {
        token: t,
        cuerpo:
          rol === 'administrador'
            ? { nombre: 'Gaby Inventada', celular: CELULAR_NUEVO, rol: 'operador' }
            : { nombre: 'Gaby Inventada', celular: CELULAR_NUEVO, rol: 'vendedor' },
      }),
    verificar: (r, rol) => {
      expect(r.json.usuario).toMatchObject({ nombre: 'Gaby Inventada', celular: `+51${CELULAR_NUEVO}`, tieneContrasena: false });
      expect(r.json.usuario.tiendaId).toBe(rol === 'dueno' ? T1.id : null);
      expect(r.json.enlace).toMatch(/^http:\/\/localhost:3001\/restablecer#[A-Za-z0-9_-]{43}$/);
    },
  },
  ...(['suspender', 'eliminar', 'cerrar-sesiones'] as const).map(
    (accion): Ruta => ({
      nombre: `usuarios.${accion}`,
      roles: GESTORES,
      llamar: (api, t) => api.accionSobre(t, BETO.id, accion),
    }),
  ),
  {
    nombre: 'usuarios.reactivar',
    roles: GESTORES,
    // Beto es el objetivo, salvo cuando es el actor («vendedor»): suspenderlo mataría su sesión y daría 401, no 403.
    // En ese caso el objetivo suspendido es Ana, y lo que se prueba es que el rol no alcanza (403).
    preparar: async (rol) => {
      await consultar("UPDATE public.usuarios SET estado = 'suspendido' WHERE id = $1", [objetivoDeReactivar(rol).id]);
    },
    llamar: (api, t, rol) => api.accionSobre(t, objetivoDeReactivar(rol).id, 'reactivar'),
  },
  {
    nombre: 'usuarios.generarEnlace',
    roles: GESTORES,
    llamar: (api, t) => api.accionSobre(t, BETO.id, 'enlace'),
    verificar: (r) => expect(r.json.enlace).toMatch(/^http:\/\/localhost:3001\/restablecer#[A-Za-z0-9_-]{43}$/),
  },
];

const CASOS = RUTAS.flatMap((ruta) => ROLES.map((rol) => ({ ruta, rol, permitido: ruta.roles.includes(rol) })));

describe.skipIf(!conBase)('CA-15 · matriz rol × ruta', () => {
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

  it.each(CASOS)('$ruta.nombre · $rol → $permitido', async ({ ruta, rol, permitido }) => {
    const token = await api.ingresarYObtenerToken(ACTORES[rol]);
    await ruta.preparar?.(rol);

    const r = await ruta.llamar(api, token, rol);

    if (permitido) {
      expect(r.status, `permitido: ${r.resumen}`).toBe(200);
      ruta.verificar?.(r, rol);
    } else {
      expect(r.status, `prohibido: ${r.resumen}`).toBe(403);
      expect(codigoDe(r)).toBe('PROHIBIDO');
    }
  });

  it('un rol sin permiso no cambia nada: Beto, Elsa y Fito sobre Ana no la tocan', async () => {
    for (const rol of ['vendedor', 'operador', 'repartidor'] as const) {
      const token = await api.ingresarYObtenerToken(ACTORES[rol]);
      for (const accion of ['suspender', 'eliminar', 'cerrar-sesiones', 'enlace']) {
        const r = await api.accionSobre(token, ANA.id, accion);
        expect(r.status, `${rol} ${accion}: ${r.resumen}`).toBe(403);
      }
    }
    expect(await estadoDe(ANA.id)).toBe('activo');
    const enlaces = await consultar<{ n: string }>('SELECT count(*) AS n FROM public.enlaces_acceso');
    expect(enlaces[0]?.n).toBe('0');
  });

  describe('el dueño solo administra a su vendedor', () => {
    let ana: string;
    beforeEach(async () => {
      ana = await api.ingresarYObtenerToken(ANA);
    });

    it.each(['dueno', 'administrador', 'operador', 'repartidor'] as const)('crear un «%s» → 403 PROHIBIDO', async (rol) => {
      await consultar("UPDATE public.usuarios SET estado = 'eliminado' WHERE id = $1", [BETO.id]);

      const r = await api.post('/usuarios', {
        token: ana,
        cuerpo: { nombre: 'Gaby Inventada', celular: CELULAR_NUEVO, rol, ...(rol === 'dueno' ? { tiendaId: T1.id } : {}) },
      });

      expect(r.status, r.resumen).toBe(403);
      expect(codigoDe(r)).toBe('PROHIBIDO');
      const filas = await consultar<{ n: string }>('SELECT count(*) AS n FROM public.usuarios WHERE celular = $1', [`+51${CELULAR_NUEVO}`]);
      expect(filas[0]?.n).toBe('0');
    });

    it.each([T1.id, T2.id])('un tiendaId (%s) en la entrada de crear se rechaza con 403, aunque sea el de su tienda', async (tiendaId) => {
      await consultar("UPDATE public.usuarios SET estado = 'eliminado' WHERE id = $1", [BETO.id]);

      const r = await api.post('/usuarios', {
        token: ana,
        cuerpo: { nombre: 'Gaby Inventada', celular: CELULAR_NUEVO, rol: 'vendedor', tiendaId },
      });

      expect(r.status, r.resumen).toBe(403);
      expect(codigoDe(r)).toBe('PROHIBIDO');
    });

    it.each([T1.id, T2.id])('un tiendaId (%s) en la entrada de listar se rechaza con 403', async (tiendaId) => {
      const r = await api.get(`/usuarios?tiendaId=${tiendaId}`, { token: ana });

      expect(r.status, r.resumen).toBe(403);
      expect(codigoDe(r)).toBe('PROHIBIDO');
    });

    it('Ana sobre una cuenta de plataforma (Dante) no la suspende ni la elimina: 403 o 404, y Dante queda intacto', async () => {
      for (const accion of ['suspender', 'eliminar', 'cerrar-sesiones', 'enlace']) {
        const r = await api.accionSobre(ana, DANTE.id, accion);
        expect([403, 404], `${accion}: ${r.resumen}`).toContain(r.status);
      }
      expect(await estadoDe(DANTE.id)).toBe('activo');
      expect((await consultar('SELECT 1 FROM public.enlaces_acceso WHERE usuario_id = $1', [DANTE.id]))).toHaveLength(0);
    });

    it('Ana sobre Carla (otra tienda) no la toca: 404', async () => {
      const r = await api.accionSobre(ana, CARLA.id, 'suspender');

      expect(r.status, r.resumen).toBe(404);
      expect(codigoDe(r)).toBe('NO_ENCONTRADO');
      expect(await estadoDe(CARLA.id)).toBe('activo');
    });
  });

  describe('el administrador crea y administra a todos', () => {
    let dante: string;
    beforeEach(async () => {
      dante = await api.ingresarYObtenerToken(DANTE);
    });

    it('crea un dueño para una tienda con cupo libre, con la tienda de la entrada', async () => {
      await consultar("UPDATE public.usuarios SET estado = 'eliminado' WHERE id = $1", [CARLA.id]);

      const r = await api.post('/usuarios', {
        token: dante,
        cuerpo: { nombre: 'Gaby Inventada', celular: CELULAR_NUEVO, rol: 'dueno', tiendaId: T2.id },
      });

      expect(r.status, r.resumen).toBe(200);
      expect(r.json.usuario).toMatchObject({ rol: 'dueno', tiendaId: T2.id });
    });

    it.each([
      ['un rol de tienda sin tiendaId', { rol: 'vendedor' }],
      ['un rol de plataforma con tiendaId', { rol: 'operador', tiendaId: T1.id }],
    ])('%s → 400 de validación y no crea nada', async (_nombre, extra) => {
      const r = await api.post('/usuarios', { token: dante, cuerpo: { nombre: 'Gaby Inventada', celular: CELULAR_NUEVO, ...extra } });

      expect(r.status, r.resumen).toBe(400);
      expect(await consultar('SELECT 1 FROM public.usuarios WHERE celular = $1', [`+51${CELULAR_NUEVO}`])).toHaveLength(0);
    });

    it('administra a cualquiera: suspende, reactiva y elimina a Carla y a Fito', async () => {
      for (const u of [CARLA, FITO]) {
        expect((await api.accionSobre(dante, u.id, 'suspender')).status).toBe(200);
        expect(await estadoDe(u.id)).toBe('suspendido');
        expect((await api.accionSobre(dante, u.id, 'reactivar')).status).toBe(200);
        expect(await estadoDe(u.id)).toBe('activo');
        expect((await api.accionSobre(dante, u.id, 'eliminar')).status).toBe(200);
        expect(await estadoDe(u.id)).toBe('eliminado');
      }
    });

    it('un usuario eliminado deja de existir para obtener y para las acciones: 404 NO_ENCONTRADO', async () => {
      expect((await api.accionSobre(dante, FITO.id, 'eliminar')).status).toBe(200);

      for (const r of [await api.get(`/usuarios/${FITO.id}`, { token: dante }), await api.accionSobre(dante, FITO.id, 'suspender')]) {
        expect(r.status, r.resumen).toBe(404);
        expect(codigoDe(r)).toBe('NO_ENCONTRADO');
      }
    });
  });

  describe('nadie se suspende ni se elimina a sí mismo; el último administrador no cae', () => {
    it.each([
      ['Ana', ANA],
      ['Dante', DANTE],
    ])('%s sobre sí misma o sí mismo → 403 PROHIBIDO y sigue activo', async (_n, yo) => {
      const token = await api.ingresarYObtenerToken(yo);

      for (const accion of ['suspender', 'eliminar']) {
        const r = await api.accionSobre(token, yo.id, accion);
        expect(r.status, `${accion}: ${r.resumen}`).toBe(403);
        expect(codigoDe(r)).toBe('PROHIBIDO');
      }
      expect(await estadoDe(yo.id)).toBe('activo');
      expect((await api.sesion(token)).status).toBe(200);
    });

    it('dos administradores que se suspenden a la vez nunca dejan la plataforma sin administrador activo', async () => {
      const otro = '0192f0a0-0000-7000-8000-000000000107';
      await consultar(
        `INSERT INTO public.usuarios (id, tienda_id, rol, nombre, celular, hash_contrasena, estado, creado_en, actualizado_en)
         SELECT $1, NULL, 'administrador', 'Hugo Inventado', '+51987654327', hash_contrasena, 'activo', creado_en, actualizado_en
         FROM public.usuarios WHERE id = $2`,
        [otro, DANTE.id],
      );
      const a = await api.ingresarYObtenerToken(DANTE);
      const b = await api.ingresarYObtenerToken({ ...DANTE, celular: '+51987654327' });

      const [ra, rb] = await Promise.all([api.accionSobre(a, otro, 'suspender'), api.accionSobre(b, DANTE.id, 'suspender')]);

      const activos = await consultar<{ n: string }>("SELECT count(*) AS n FROM public.usuarios WHERE rol = 'administrador' AND estado = 'activo'");
      expect(Number(activos[0]?.n), `respuestas ${ra.status} y ${rb.status}`).toBeGreaterThanOrEqual(1);
      for (const r of [ra, rb]) expect([200, 401, 409], r.resumen).toContain(r.status);
      expect([ra.status, rb.status].filter((s) => s === 200).length).toBeLessThanOrEqual(1);
    });
  });

  it('un id que no existe da 404 NO_ENCONTRADO, igual para el dueño y para el administrador', async () => {
    const ana = await api.ingresarYObtenerToken(ANA);
    const dante = await api.ingresarYObtenerToken(DANTE);

    const cuerpos = new Set<string>();
    for (const t of [ana, dante]) {
      const r = await api.get(`/usuarios/${INEXISTENTE}`, { token: t });
      expect(r.status, r.resumen).toBe(404);
      expect(codigoDe(r)).toBe('NO_ENCONTRADO');
      cuerpos.add(r.texto);
    }
    expect(cuerpos.size).toBe(1);
  });
});
