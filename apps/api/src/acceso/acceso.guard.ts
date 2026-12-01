import { Inject, Injectable, type CanActivate, type ExecutionContext, type Type } from '@nestjs/common';
import { ModuleRef } from '@nestjs/core';
import { unlazy } from '@orpc/server';
import { validarSesion } from '@regalos/aplicacion';
import { errorConNombre, esRolDeTienda, type MetaAcceso, type Rol } from '@regalos/contracts';
import { crearContextoPlataforma, crearContextoTienda } from '@regalos/db';
import type { Response } from 'express';
import { cookieBorrada, leerCookieDeSesion } from './cookie.js';
import { DEPS_ACCESO, type ActorAcceso, type DepsAcceso, type PeticionConActor } from './tipos.js';
import { OPCIONES_APP, type OpcionesApp } from '../opciones.js';

const METODOS_QUE_NO_MODIFICAN: ReadonlySet<string> = new Set(['GET', 'HEAD', 'OPTIONS']);

type DeclaracionDeAcceso = NonNullable<MetaAcceso['acceso']>;
type Manejador = (...args: unknown[]) => unknown;

/** Lo que un procedimiento montado dice de sí mismo: su ruta y el acceso declarado en el contrato. */
export interface RutaMontada {
  readonly metodo: string;
  readonly ruta: string;
  readonly acceso: DeclaracionDeAcceso | undefined;
}

/**
 * Lee la declaración de acceso del procedimiento que implementa `manejador` (el método del controlador que
 * `@Implement` generó). `controlador` es la instancia; el método devuelve el procedimiento (o uno diferido).
 */
export async function leerRutaMontada(manejador: Manejador, controlador: unknown): Promise<RutaMontada> {
  const montado = await Reflect.apply(manejador, controlador, []);
  const { default: procedimiento } = await unlazy(montado as Parameters<typeof unlazy>[0]);
  const def = (procedimiento as { '~orpc'?: { meta?: MetaAcceso; route?: { method?: string; path?: string } } })['~orpc'];
  return {
    metodo: def?.route?.method ?? 'GET',
    ruta: def?.route?.path ?? '?',
    acceso: def?.meta?.acceso,
  };
}

/**
 * Guard global del acceso (spec 005): lee el `acceso` declarado en el contrato para la ruta montada, exige el
 * `Origin` del panel en lo que modifica, valida la sesión y es el único constructor de `ContextoTienda` y
 * `ContextoPlataforma`. Lo no declarado se niega.
 */
@Injectable()
export class AccesoGuard implements CanActivate {
  private readonly declaradas = new WeakMap<object, Promise<RutaMontada>>();
  private readonly origenDelPanel: string;

  constructor(
    @Inject(ModuleRef) private readonly moduleRef: ModuleRef,
    @Inject(OPCIONES_APP) private readonly opciones: OpcionesApp,
    @Inject(DEPS_ACCESO) private readonly deps: DepsAcceso,
  ) {
    this.origenDelPanel = new URL(opciones.config.panelUrl).origin;
  }

  async canActivate(context: ExecutionContext): Promise<boolean> {
    if (context.getType() !== 'http') throw errorConNombre('PROHIBIDO');
    const req = context.switchToHttp().getRequest<PeticionConActor>();
    const res = context.switchToHttp().getResponse<Response>();

    const { acceso } = await this.rutaDe(context);
    if (acceso === undefined) throw errorConNombre('PROHIBIDO');

    // El `Origin` va antes que la sesión: un origen ajeno da 403 también sin sesión (CA-9).
    if (!METODOS_QUE_NO_MODIFICAN.has(req.method.toUpperCase()) && req.headers.origin !== this.origenDelPanel) {
      throw errorConNombre('PROHIBIDO');
    }
    if (acceso === 'publico') return true;

    let sesion;
    try {
      sesion = await validarSesion(this.deps, leerCookieDeSesion(req.headers.cookie));
    } catch (error) {
      if (esNoAutenticado(error)) res.append('Set-Cookie', cookieBorrada());
      throw error;
    }
    if (!acceso.includes(sesion.usuario.rol)) throw errorConNombre('PROHIBIDO');

    const actor: ActorAcceso = {
      usuario: sesion.usuario,
      sesionId: sesion.sesionId,
      contexto: contextoDe(sesion.usuario.rol, sesion.usuario.tiendaId),
    };
    req.actorAcceso = actor;
    return true;
  }

  private rutaDe(context: ExecutionContext): Promise<RutaMontada> {
    const manejador = context.getHandler();
    let ruta = this.declaradas.get(manejador);
    if (ruta === undefined) {
      const controlador = this.moduleRef.get(context.getClass() as Type<unknown>, { strict: false });
      ruta = leerRutaMontada(manejador as Manejador, controlador);
      this.declaradas.set(manejador, ruta);
    }
    return ruta;
  }
}

function esNoAutenticado(error: unknown): boolean {
  return typeof error === 'object' && error !== null && (error as { code?: unknown }).code === 'NO_AUTENTICADO';
}

/** Un rol de tienda recibe `ContextoTienda`; uno de plataforma, `ContextoPlataforma`; nunca los dos. */
function contextoDe(rol: Rol, tiendaId: string | null): ActorAcceso['contexto'] {
  if (esRolDeTienda(rol)) {
    if (tiendaId === null) throw errorConNombre('PROHIBIDO');
    return crearContextoTienda(tiendaId);
  }
  return crearContextoPlataforma(rol);
}
