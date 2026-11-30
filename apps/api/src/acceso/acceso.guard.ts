import { Injectable, type CanActivate, type ExecutionContext } from '@nestjs/common';

/**
 * Guard global del acceso (spec 005): lee el `acceso` declarado en la meta del procedimiento montado, valida la
 * sesión y es el único constructor de `ContextoTienda` y `ContextoPlataforma`. Se registra como `APP_GUARD` en T12;
 * hasta entonces no está montado.
 */
@Injectable()
export class AccesoGuard implements CanActivate {
  canActivate(context: ExecutionContext): Promise<boolean> {
    void context;
    throw new Error('no implementado');
  }
}
