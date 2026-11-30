import { Controller, Inject, Req } from '@nestjs/common';
import { Implement, implement } from '@orpc/nest';
import { ORPCError } from '@orpc/client';
import {
  cambiarContrasena,
  cerrarOtrasSesiones,
  cerrarSesionesDeUsuario,
  crearUsuario,
  eliminarUsuario,
  generarEnlace,
  ingresar,
  listarUsuarios,
  obtenerUsuario,
  reactivarUsuario,
  restablecer,
  salir,
  suspenderUsuario,
} from '@regalos/aplicacion';
import { contrato, errorConNombre, esRolDeTienda } from '@regalos/contracts';
import { cookieBorrada, cookieDeSesionNueva } from './cookie.js';
import { DEPS_ACCESO, type ActorAcceso, type DepsAcceso, type PeticionConActor } from './tipos.js';

/** El actor que el guard validó; sin él (no debería pasar en una ruta con sesión) es `NO_AUTENTICADO`. */
function actorDe(req: PeticionConActor | undefined): ActorAcceso {
  if (req?.actorAcceso === undefined) throw errorConNombre('NO_AUTENTICADO');
  return req.actorAcceso;
}

/**
 * Implementa el contrato `acceso` (spec 005). El guard global ya validó el `Origin`, la sesión y el rol; aquí solo se
 * llama al caso de uso con el actor de la petición. La petición llega por parámetro: el guard también llama a este
 * método sin ella solo para leer la meta del procedimiento, así que los manejadores la leen al ejecutarse.
 */
@Controller()
export class AccesoController {
  constructor(@Inject(DEPS_ACCESO) private readonly deps: DepsAcceso) {}

  @Implement(contrato.acceso)
  acceso(@Req() req?: PeticionConActor) {
    const deps = this.deps;
    const os = implement(contrato.acceso);
    return os.router({
      ingresar: os.ingresar.handler(async ({ input }) => {
        const r = await ingresar(deps, {
          celular: input.celular,
          contrasena: input.contrasena,
          ip: req?.ip ?? req?.socket.remoteAddress ?? '',
        });
        const segundos = Math.ceil((r.venceEn.getTime() - deps.reloj.ahora().getTime()) / 1000);
        req?.res?.append('Set-Cookie', cookieDeSesionNueva(r.token, segundos));
        return { usuario: r.usuario };
      }),
      salir: os.salir.handler(async () => {
        await salir(deps, actorDe(req));
        req?.res?.append('Set-Cookie', cookieBorrada());
        return {};
      }),
      sesion: os.sesion.handler(() => ({ usuario: actorDe(req).usuario })),
      cambiarContrasena: os.cambiarContrasena.handler(async ({ input }) => {
        await cambiarContrasena(deps, actorDe(req), input);
        return {};
      }),
      cerrarOtrasSesiones: os.cerrarOtrasSesiones.handler(async () => {
        await cerrarOtrasSesiones(deps, actorDe(req));
        return {};
      }),
      restablecer: os.restablecer.handler(async ({ input }) => {
        await restablecer(deps, input);
        return {};
      }),
      usuarios: {
        listar: os.usuarios.listar.handler(async ({ input }) => ({
          usuarios: [...(await listarUsuarios(deps, actorDe(req), input))],
        })),
        obtener: os.usuarios.obtener.handler(async ({ input }) => ({
          usuario: await obtenerUsuario(deps, actorDe(req), input.id),
        })),
        crear: os.usuarios.crear.handler(async ({ input }) => {
          const actor = actorDe(req);
          // Un administrador que crea un rol de tienda debe decir la tienda: falta de dato, no de recurso (400).
          if (actor.usuario.rol === 'administrador' && esRolDeTienda(input.rol) && input.tiendaId === undefined) {
            throw new ORPCError('BAD_REQUEST', { status: 400 });
          }
          return crearUsuario(deps, actor, input);
        }),
        suspender: os.usuarios.suspender.handler(async ({ input }) => ({
          usuario: await suspenderUsuario(deps, actorDe(req), input.id),
        })),
        reactivar: os.usuarios.reactivar.handler(async ({ input }) => ({
          usuario: await reactivarUsuario(deps, actorDe(req), input.id),
        })),
        eliminar: os.usuarios.eliminar.handler(async ({ input }) => ({
          usuario: await eliminarUsuario(deps, actorDe(req), input.id),
        })),
        generarEnlace: os.usuarios.generarEnlace.handler(async ({ input }) => generarEnlace(deps, actorDe(req), input.id)),
        cerrarSesiones: os.usuarios.cerrarSesiones.handler(async ({ input }) => {
          await cerrarSesionesDeUsuario(deps, actorDe(req), input.id);
          return {};
        }),
      },
    });
  }
}
