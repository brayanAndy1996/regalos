import { Controller } from '@nestjs/common';
import { Implement, implement } from '@orpc/nest';
import { contrato } from '@regalos/contracts';

function noImplementado(): never {
  throw new Error('no implementado');
}

/** Implementa el contrato `acceso` (spec 005). Cada ruta se llena en T11 y T12; aquí solo la forma. */
@Controller()
export class AccesoController {
  @Implement(contrato.acceso)
  acceso() {
    const os = implement(contrato.acceso);
    return os.router({
      ingresar: os.ingresar.handler(noImplementado),
      salir: os.salir.handler(noImplementado),
      sesion: os.sesion.handler(noImplementado),
      cambiarContrasena: os.cambiarContrasena.handler(noImplementado),
      cerrarOtrasSesiones: os.cerrarOtrasSesiones.handler(noImplementado),
      restablecer: os.restablecer.handler(noImplementado),
      usuarios: {
        listar: os.usuarios.listar.handler(noImplementado),
        obtener: os.usuarios.obtener.handler(noImplementado),
        crear: os.usuarios.crear.handler(noImplementado),
        suspender: os.usuarios.suspender.handler(noImplementado),
        reactivar: os.usuarios.reactivar.handler(noImplementado),
        eliminar: os.usuarios.eliminar.handler(noImplementado),
        generarEnlace: os.usuarios.generarEnlace.handler(noImplementado),
        cerrarSesiones: os.usuarios.cerrarSesiones.handler(noImplementado),
      },
    });
  }
}
