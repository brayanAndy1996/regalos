// Spec 005 · T6 · Casos de uso de usuarios (CA-14 a CA-16; RF-002, RF-006; PA-4): cupo de rol, permisos por rol,
// aislamiento entre tiendas (CO-09 a nivel de caso de uso), a uno mismo y último administrador.
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { hayBase } from '../../../db/test/arnes/index.js';
import {
  cerrarSesionesDeUsuario,
  crearUsuario,
  eliminarUsuario,
  generarEnlace,
  ingresar,
  listarUsuarios,
  obtenerUsuario,
  reactivarUsuario,
  suspenderUsuario,
  type EntradaCrearUsuario,
} from '../../src/acceso/index.js';
import {
  CONTRASENA,
  GAEL,
  HUGO,
  INEXISTENTE,
  IP_A,
  T1,
  T2,
  U,
  abrirSesion,
  actorConSesion,
  agregarUsuario,
  causaContiene,
  cerrarAcceso,
  conFalla,
  contar,
  crearEntorno,
  enlacesDe,
  errorDe,
  filaDeUsuario,
  fijarEstadoUsuario,
  prepararAcceso,
  reiniciar,
  sesionesDe,
  sql,
  usuarioSesion,
  type Entorno,
  type UsuarioPrueba,
} from './ayuda.js';

vi.setConfig({ testTimeout: 60_000 });
const conBase = await hayBase();

const CUPO = { code: 'CUPO_DE_ROL_LLENO', status: 409 } as const;
const PROHIBIDO = { code: 'PROHIBIDO', status: 403 } as const;
const NO_ENCONTRADO = { code: 'NO_ENCONTRADO', status: 404 } as const;
const T3 = '0192f0a0-0000-7000-8000-000000000003';

const vendedorEnT2 = (celular: string): EntradaCrearUsuario => ({ nombre: 'Gina Inventada', celular, rol: 'vendedor', tiendaId: T2.id });

describe.skipIf(!conBase)('usuarios', () => {
  beforeAll(prepararAcceso);
  afterAll(async () => {
    await sql('DELETE FROM public.tiendas WHERE id = $1', [T3]).catch(() => undefined);
    await cerrarAcceso();
  });

  let e: Entorno;
  beforeEach(async () => {
    e = crearEntorno();
    await reiniciar(e.reloj);
  });

  const comoAna = () => actorConSesion(e.reloj, U.ana);
  const comoCarla = () => actorConSesion(e.reloj, U.carla);
  const comoDante = () => actorConSesion(e.reloj, U.dante);

  describe('CA-14 · cupo de rol (RF-002)', () => {
    it('con Ana y Beto, el administrador no puede crear otro dueño ni otro vendedor en T1 → CUPO_DE_ROL_LLENO 409', async () => {
      const dante = await comoDante();
      for (const rol of ['dueno', 'vendedor'] as const) {
        expect(
          await errorDe(crearUsuario(e.deps, dante, { nombre: 'Otro Inventado', celular: '+51987654330', rol, tiendaId: T1.id })),
        ).toMatchObject(CUPO);
      }
      expect(await contar('usuarios')).toBe(6);
    });

    it('Ana tampoco puede crear otro vendedor en su tienda → CUPO_DE_ROL_LLENO', async () => {
      const ana = await comoAna();
      expect(await errorDe(crearUsuario(e.deps, ana, { nombre: 'Otro Inventado', celular: '+51987654330', rol: 'vendedor' }))).toMatchObject(CUPO);
    });

    it('un vendedor suspendido ocupa cupo; uno eliminado lo libera', async () => {
      const ana = await comoAna();
      await suspenderUsuario(e.deps, ana, U.beto.id);
      const intento = { nombre: 'Nuevo Inventado', celular: '+51987654330', rol: 'vendedor' as const };
      expect(await errorDe(crearUsuario(e.deps, ana, intento))).toMatchObject(CUPO);
      await eliminarUsuario(e.deps, ana, U.beto.id);
      const { usuario } = await crearUsuario(e.deps, ana, intento);
      expect(usuario).toMatchObject({ rol: 'vendedor', tiendaId: T1.id, estado: 'activo' });
    });

    it('Carla crea un vendedor sin `tiendaId`: la tienda sale de su sesión (T2)', async () => {
      const carla = await comoCarla();
      const { usuario } = await crearUsuario(e.deps, carla, { nombre: GAEL.nombre, celular: GAEL.celular, rol: 'vendedor' });
      expect(usuario.tiendaId).toBe(T2.id);
    });

    it('varios `crearUsuario` de vendedor en T2 a la vez: uno 200 y el resto CUPO_DE_ROL_LLENO', async () => {
      const dante = await comoDante();
      const resultados = await Promise.allSettled(
        Array.from({ length: 6 }, (_, i) => crearUsuario(e.deps, dante, vendedorEnT2(`+5198765440${i}`))),
      );
      const buenos = resultados.filter((r) => r.status === 'fulfilled');
      const malos = resultados.filter((r): r is PromiseRejectedResult => r.status === 'rejected');
      expect(buenos).toHaveLength(1);
      expect(malos).toHaveLength(5);
      for (const m of malos) expect(m.reason).toMatchObject(CUPO);
      expect(await contar('usuarios', "tienda_id = $1 AND rol = 'vendedor' AND estado <> 'eliminado'", [T2.id])).toBe(1);
      // Los intentos perdidos no dejaron enlaces ni usuarios sueltos.
      expect(await contar('enlaces_acceso')).toBe(1);
    });

    it('un celular de otra tienda → CELULAR_EN_USO 409 sin nombrar tienda ni usuario', async () => {
      const dante = await comoDante();
      const err = await errorDe(crearUsuario(e.deps, dante, vendedorEnT2(U.beto.celular)));
      expect(err).toMatchObject({ code: 'CELULAR_EN_USO', status: 409 });
      const texto = JSON.stringify(err);
      for (const prohibido of [T1.nombre, T2.nombre, U.beto.nombre, 'Beto', U.beto.id, T1.id, U.beto.celular, '987654322']) {
        expect(texto).not.toContain(prohibido);
      }
      expect(await contar('usuarios')).toBe(6);
    });

    it('el celular de un usuario eliminado se puede volver a usar; el de un suspendido, no', async () => {
      const dante = await comoDante();
      await fijarEstadoUsuario(U.elsa.id, 'suspendido');
      expect(
        await errorDe(crearUsuario(e.deps, dante, { nombre: 'Otra Inventada', celular: U.elsa.celular, rol: 'operador' })),
      ).toMatchObject({ code: 'CELULAR_EN_USO' });
      await fijarEstadoUsuario(U.elsa.id, 'eliminado');
      const { usuario } = await crearUsuario(e.deps, dante, { nombre: 'Otra Inventada', celular: U.elsa.celular, rol: 'operador' });
      expect(usuario.celular).toBe(U.elsa.celular);
    });

    it('dos altas a la vez con el mismo celular: una 200 y la otra CELULAR_EN_USO', async () => {
      const dante = await comoDante();
      const resultados = await Promise.allSettled([
        crearUsuario(e.deps, dante, { nombre: 'Uno Inventado', celular: '+51987654350', rol: 'operador' }),
        crearUsuario(e.deps, dante, { nombre: 'Dos Inventado', celular: '+51987654350', rol: 'repartidor' }),
      ]);
      expect(resultados.filter((r) => r.status === 'fulfilled')).toHaveLength(1);
      const mala = resultados.find((r): r is PromiseRejectedResult => r.status === 'rejected');
      expect(mala?.reason).toMatchObject({ code: 'CELULAR_EN_USO', status: 409 });
    });

    it('el administrador crea cualquier rol: administrador, operador, repartidor y dueño de una tienda sin dueño', async () => {
      await sql("INSERT INTO public.tiendas (id, nombre, estado, creada_en) VALUES ($1, 'Regalos Sol', 'activa', $2)", [T3, e.reloj.ahora()]);
      const dante = await comoDante();
      const altas: [EntradaCrearUsuario, string | null][] = [
        [{ nombre: 'Admin Inventado', celular: '+51987654361', rol: 'administrador' }, null],
        [{ nombre: 'Oper Inventada', celular: '+51987654362', rol: 'operador' }, null],
        [{ nombre: 'Repa Inventado', celular: '+51987654363', rol: 'repartidor' }, null],
        [{ nombre: 'Dueña Inventada', celular: '+51987654364', rol: 'dueno', tiendaId: T3 }, T3],
      ];
      for (const [entrada, tiendaId] of altas) {
        const { usuario } = await crearUsuario(e.deps, dante, entrada);
        expect(usuario).toMatchObject({ rol: entrada.rol, tiendaId, estado: 'activo', tieneContrasena: false });
      }
    });

    it('el administrador que da una tienda inexistente → NO_ENCONTRADO', async () => {
      const dante = await comoDante();
      expect(
        await errorDe(crearUsuario(e.deps, dante, { nombre: 'Dueña Inventada', celular: '+51987654365', rol: 'dueno', tiendaId: INEXISTENTE })),
      ).toMatchObject(NO_ENCONTRADO);
      expect(await contar('usuarios')).toBe(6);
    });
  });

  describe('CA-15 · permisos por rol (RF-006, PA-4)', () => {
    it('Ana (dueño) no crea dueños, administradores ni cuentas de plataforma → PROHIBIDO', async () => {
      const ana = await comoAna();
      await sql("UPDATE public.usuarios SET estado = 'eliminado' WHERE id = $1", [U.beto.id]);
      for (const rol of ['dueno', 'administrador', 'operador', 'repartidor'] as const) {
        expect(await errorDe(crearUsuario(e.deps, ana, { nombre: 'Intruso Inventado', celular: '+51987654370', rol }))).toMatchObject(PROHIBIDO);
      }
      expect(await contar('usuarios')).toBe(6);
    });

    it('un `tiendaId` en la entrada de un rol de tienda se rechaza, sea de otra tienda o la propia', async () => {
      const ana = await comoAna();
      await sql("UPDATE public.usuarios SET estado = 'eliminado' WHERE id = $1", [U.beto.id]);
      for (const tiendaId of [T2.id, T1.id]) {
        expect(
          await errorDe(crearUsuario(e.deps, ana, { nombre: 'Intruso Inventado', celular: '+51987654371', rol: 'vendedor', tiendaId })),
        ).toMatchObject(PROHIBIDO);
      }
      expect(await errorDe(listarUsuarios(e.deps, ana, { tiendaId: T2.id }))).toMatchObject(PROHIBIDO);
      expect(await contar('usuarios')).toBe(6);
    });

    const ACCIONES = {
      listar: (e: Entorno, a: Awaited<ReturnType<typeof actorConSesion>>) => listarUsuarios(e.deps, a, {}),
      obtener: (e: Entorno, a: Awaited<ReturnType<typeof actorConSesion>>) => obtenerUsuario(e.deps, a, U.ana.id),
      crear: (e: Entorno, a: Awaited<ReturnType<typeof actorConSesion>>) =>
        crearUsuario(e.deps, a, { nombre: 'Intruso Inventado', celular: '+51987654372', rol: 'operador' }),
      suspender: (e: Entorno, a: Awaited<ReturnType<typeof actorConSesion>>) => suspenderUsuario(e.deps, a, U.ana.id),
      reactivar: (e: Entorno, a: Awaited<ReturnType<typeof actorConSesion>>) => reactivarUsuario(e.deps, a, U.ana.id),
      eliminar: (e: Entorno, a: Awaited<ReturnType<typeof actorConSesion>>) => eliminarUsuario(e.deps, a, U.ana.id),
      generarEnlace: (e: Entorno, a: Awaited<ReturnType<typeof actorConSesion>>) => generarEnlace(e.deps, a, U.ana.id),
      cerrarSesiones: (e: Entorno, a: Awaited<ReturnType<typeof actorConSesion>>) => cerrarSesionesDeUsuario(e.deps, a, U.ana.id),
    };

    it.each([U.beto, U.elsa, U.fito])('$rol no puede usar ninguna ruta de usuarios → PROHIBIDO y nada cambia', async (u: UsuarioPrueba) => {
      const actor = await actorConSesion(e.reloj, u);
      const ana = await abrirSesion(e.reloj, U.ana);
      const antes = await sql('SELECT row_to_json(t)::jsonb AS f FROM public.usuarios t ORDER BY id');
      for (const [nombre, accion] of Object.entries(ACCIONES)) {
        expect(await errorDe(accion(e, actor)), nombre).toMatchObject(PROHIBIDO);
      }
      expect(await sql('SELECT row_to_json(t)::jsonb AS f FROM public.usuarios t ORDER BY id')).toEqual(antes);
      expect(await sesionesDe(U.ana.id)).toBe(1);
      expect(ana.token).toBeTruthy();
    });

    it('Ana administra a su vendedor: suspender, reactivar, generar enlace y cerrar sesiones', async () => {
      const ana = await comoAna();
      const beto = await abrirSesion(e.reloj, U.beto);
      expect(await suspenderUsuario(e.deps, ana, U.beto.id)).toMatchObject({ id: U.beto.id, estado: 'suspendido' });
      expect(await reactivarUsuario(e.deps, ana, U.beto.id)).toMatchObject({ id: U.beto.id, estado: 'activo' });
      const { enlace } = await generarEnlace(e.deps, ana, U.beto.id);
      expect(enlace).toContain('/restablecer#');
      await abrirSesion(e.reloj, U.beto);
      await cerrarSesionesDeUsuario(e.deps, ana, U.beto.id);
      expect(await sesionesDe(U.beto.id)).toBe(0);
      expect(beto.token).toBeTruthy();
      expect(await eliminarUsuario(e.deps, ana, U.beto.id)).toMatchObject({ id: U.beto.id, estado: 'eliminado' });
    });

    it('Dante administra a cualquiera, de cualquier tienda o de plataforma', async () => {
      const dante = await comoDante();
      for (const u of [U.ana, U.beto, U.carla, U.elsa, U.fito]) {
        expect(await suspenderUsuario(e.deps, dante, u.id)).toMatchObject({ id: u.id, estado: 'suspendido' });
        expect(await reactivarUsuario(e.deps, dante, u.id)).toMatchObject({ id: u.id, estado: 'activo' });
      }
      expect((await obtenerUsuario(e.deps, dante, U.carla.id)).nombre).toBe('Carla Inventada');
    });

    it('Ana no suspende ni elimina su propia cuenta (PROHIBIDO)', async () => {
      const ana = await comoAna();
      expect(await errorDe(suspenderUsuario(e.deps, ana, U.ana.id))).toMatchObject(PROHIBIDO);
      expect(await errorDe(eliminarUsuario(e.deps, ana, U.ana.id))).toMatchObject(PROHIBIDO);
      expect((await filaDeUsuario(U.ana.id))?.estado).toBe('activo');
      expect(await sesionesDe(U.ana.id)).toBe(1);
    });

    it('un administrador no se suspende ni se elimina a sí mismo (PROHIBIDO) aunque haya otro administrador', async () => {
      await agregarUsuario(e.reloj, HUGO);
      const dante = await comoDante();
      expect(await errorDe(suspenderUsuario(e.deps, dante, U.dante.id))).toMatchObject(PROHIBIDO);
      expect(await errorDe(eliminarUsuario(e.deps, dante, U.dante.id))).toMatchObject(PROHIBIDO);
      expect((await filaDeUsuario(U.dante.id))?.estado).toBe('activo');
    });

    it('con otro administrador activo, Dante puede suspender y eliminar a Hugo', async () => {
      await agregarUsuario(e.reloj, HUGO);
      const dante = await comoDante();
      expect(await suspenderUsuario(e.deps, dante, HUGO.id)).toMatchObject({ estado: 'suspendido' });
      expect(await eliminarUsuario(e.deps, dante, HUGO.id)).toMatchObject({ estado: 'eliminado' });
    });

    it('el último administrador activo no se suspende ni se elimina → ULTIMO_ADMINISTRADOR 409', async () => {
      // Hugo está suspendido: Dante es el único activo. Hugo actúa con un actor que se armó antes de su suspensión.
      await agregarUsuario(e.reloj, HUGO);
      const hugo = await actorConSesion(e.reloj, HUGO);
      await fijarEstadoUsuario(HUGO.id, 'suspendido');
      const dante = await filaDeUsuario(U.dante.id);
      expect(await errorDe(suspenderUsuario(e.deps, hugo, U.dante.id))).toMatchObject({ code: 'ULTIMO_ADMINISTRADOR', status: 409 });
      expect(await errorDe(eliminarUsuario(e.deps, hugo, U.dante.id))).toMatchObject({ code: 'ULTIMO_ADMINISTRADOR', status: 409 });
      expect(await filaDeUsuario(U.dante.id)).toEqual(dante);
    });

    it('dos administradores que se suspenden a la vez: uno lo logra y el otro recibe ULTIMO_ADMINISTRADOR; queda uno activo', async () => {
      await agregarUsuario(e.reloj, HUGO);
      const dante = await comoDante();
      const hugo = await actorConSesion(e.reloj, HUGO);
      for (const accion of [suspenderUsuario, eliminarUsuario]) {
        await reiniciar(e.reloj);
        await agregarUsuario(e.reloj, HUGO);
        const [a, b] = await Promise.allSettled([
          accion(e.deps, dante, HUGO.id),
          accion(e.deps, hugo, U.dante.id),
        ]);
        expect([a.status, b.status].sort()).toEqual(['fulfilled', 'rejected']);
        const mala = [a, b].find((r): r is PromiseRejectedResult => r.status === 'rejected');
        expect(mala?.reason).toMatchObject({ code: 'ULTIMO_ADMINISTRADOR', status: 409 });
        expect(await contar('usuarios', "rol = 'administrador' AND estado = 'activo'")).toBe(1);
      }
    });

    it('reactivar solo devuelve a un suspendido; un eliminado sigue invisible (NO_ENCONTRADO)', async () => {
      const dante = await comoDante();
      await eliminarUsuario(e.deps, dante, U.beto.id);
      expect(await errorDe(reactivarUsuario(e.deps, dante, U.beto.id))).toMatchObject(NO_ENCONTRADO);
      expect((await filaDeUsuario(U.beto.id))?.estado).toBe('eliminado');
    });

    it('un suspendido reactivado vuelve a ingresar', async () => {
      const ana = await comoAna();
      await suspenderUsuario(e.deps, ana, U.beto.id);
      expect(await errorDe(ingresar(e.deps, { celular: U.beto.celular, contrasena: CONTRASENA, ip: IP_A }))).toMatchObject({
        code: 'ACCESO_SUSPENDIDO',
      });
      await reactivarUsuario(e.deps, ana, U.beto.id);
      expect((await ingresar(e.deps, { celular: U.beto.celular, contrasena: CONTRASENA, ip: IP_A })).usuario.id).toBe(U.beto.id);
    });

    it('eliminar: borra sesiones y enlaces, libera el celular y deja al usuario invisible', async () => {
      const ana = await comoAna();
      await abrirSesion(e.reloj, U.beto);
      await generarEnlace(e.deps, ana, U.beto.id);
      const salida = await eliminarUsuario(e.deps, ana, U.beto.id);
      expect(salida).toMatchObject({ id: U.beto.id, estado: 'eliminado' });
      expect(await sesionesDe(U.beto.id)).toBe(0);
      expect(await enlacesDe(U.beto.id)).toBe(0);
      expect(await errorDe(obtenerUsuario(e.deps, ana, U.beto.id))).toMatchObject(NO_ENCONTRADO);
      expect((await listarUsuarios(e.deps, ana, {})).map((x) => x.id)).toEqual([U.ana.id]);
      expect(await errorDe(ingresar(e.deps, { celular: U.beto.celular, contrasena: CONTRASENA, ip: IP_A }))).toMatchObject({
        code: 'CREDENCIALES_INVALIDAS',
      });
    });

    it('eliminar y borrar sesiones y enlaces van en la misma transacción', async () => {
      const ana = await comoAna();
      await generarEnlace(e.deps, ana, U.beto.id);
      const fallo = await conFalla('enlaces_acceso', 'DELETE', null, () =>
        eliminarUsuario(e.deps, ana, U.beto.id).then(
          () => undefined,
          (x: unknown) => x,
        ),
      );
      expect(causaContiene(fallo, 'falla inducida por la prueba')).toBe(true);
      expect((await filaDeUsuario(U.beto.id))?.estado).toBe('activo');
    });
  });

  describe('listar y obtener', () => {
    it('Ana lista solo su tienda; el administrador, todos; con `tiendaId`, la tienda pedida', async () => {
      await agregarUsuario(e.reloj, GAEL);
      const ana = await comoAna();
      const dante = await comoDante();
      expect((await listarUsuarios(e.deps, ana, {})).map((u) => u.id).sort()).toEqual([U.ana.id, U.beto.id].sort());
      expect((await listarUsuarios(e.deps, dante, {})).map((u) => u.id).sort()).toEqual(
        [U.ana, U.beto, U.carla, U.dante, U.elsa, U.fito, GAEL].map((u) => u.id).sort(),
      );
      expect((await listarUsuarios(e.deps, dante, { tiendaId: T2.id })).map((u) => u.id).sort()).toEqual([U.carla.id, GAEL.id].sort());
    });

    it('la forma de un usuario es la del contrato y nunca incluye el hash', async () => {
      const ana = await comoAna();
      const [primero] = await listarUsuarios(e.deps, ana, {});
      expect(primero).toBeDefined();
      for (const u of await listarUsuarios(e.deps, ana, {})) {
        expect(Object.keys(u).sort()).toEqual(['celular', 'estado', 'id', 'nombre', 'rol', 'tiendaId', 'tieneContrasena']);
        expect(u.tieneContrasena).toBe(true);
        expect(JSON.stringify(u)).not.toContain('argon2');
      }
      expect((await obtenerUsuario(e.deps, ana, U.beto.id))).toEqual({
        ...usuarioSesion(U.beto),
        celular: U.beto.celular,
        estado: 'activo',
        tieneContrasena: true,
      });
    });

    it('Ana no ve a los de plataforma ni a los de T2', async () => {
      const ana = await comoAna();
      for (const u of [U.carla, U.dante, U.elsa, U.fito]) {
        expect(await errorDe(obtenerUsuario(e.deps, ana, u.id))).toMatchObject(NO_ENCONTRADO);
      }
    });
  });

  describe('CA-16 · una tienda no toca a la otra (CO-09 en el caso de uso)', () => {
    it('Carla sobre el id de Beto: el mismo error que para un id inexistente, y Beto intacto', async () => {
      await agregarUsuario(e.reloj, GAEL);
      const carla = await comoCarla();
      await abrirSesion(e.reloj, U.beto);
      const beto = await filaDeUsuario(U.beto.id);
      const acciones: [string, (id: string) => Promise<unknown>][] = [
        ['obtener', (id) => obtenerUsuario(e.deps, carla, id)],
        ['suspender', (id) => suspenderUsuario(e.deps, carla, id)],
        ['reactivar', (id) => reactivarUsuario(e.deps, carla, id)],
        ['eliminar', (id) => eliminarUsuario(e.deps, carla, id)],
        ['generarEnlace', (id) => generarEnlace(e.deps, carla, id)],
        ['cerrarSesiones', (id) => cerrarSesionesDeUsuario(e.deps, carla, id)],
      ];
      for (const [nombre, accion] of acciones) {
        const ajeno = await errorDe(accion(U.beto.id));
        const inexistente = await errorDe(accion(INEXISTENTE));
        expect(ajeno, nombre).toMatchObject(NO_ENCONTRADO);
        expect(ajeno, nombre).toEqual(inexistente);
        expect(JSON.stringify(ajeno)).not.toContain('Beto');
      }
      expect(await filaDeUsuario(U.beto.id)).toEqual(beto);
      expect(await sesionesDe(U.beto.id)).toBe(1);
      expect(await enlacesDe(U.beto.id)).toBe(0);
      expect((await listarUsuarios(e.deps, carla, {})).map((u) => u.id).sort()).toEqual([U.carla.id, GAEL.id].sort());
    });

    it('lo mismo al revés: Ana sobre Gael o Carla (T2) y sobre el administrador', async () => {
      await agregarUsuario(e.reloj, GAEL);
      const ana = await comoAna();
      for (const objetivo of [GAEL, U.carla, U.dante]) {
        for (const accion of [obtenerUsuario, suspenderUsuario, reactivarUsuario, eliminarUsuario, generarEnlace, cerrarSesionesDeUsuario]) {
          expect(await errorDe(accion(e.deps, ana, objetivo.id))).toMatchObject(NO_ENCONTRADO);
        }
        expect((await filaDeUsuario(objetivo.id))?.estado).toBe('activo');
      }
    });

    it('el administrador no está limitado a una tienda y un id con forma inválida no es un error distinto', async () => {
      const dante = await comoDante();
      expect((await obtenerUsuario(e.deps, dante, U.beto.id)).id).toBe(U.beto.id);
      expect(await errorDe(obtenerUsuario(e.deps, dante, INEXISTENTE))).toMatchObject(NO_ENCONTRADO);
    });
  });
});
