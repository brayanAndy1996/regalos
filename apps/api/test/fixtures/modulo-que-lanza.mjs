// Fixture de prueba (spec 003, T5): se precarga con `node --import` antes de `dist/main.js`.
// Envuelve el módulo raíz que `main.ts` pasa a NestFactory.create y le agrega un controlador
// que lanza errores con un dato personal inventado. Así la prueba ejercita el arranque real
// (logger, adaptador de Nest, manejadores de proceso) sin tocar el código de producción.
// JavaScript plano: los decoradores se aplican a mano porque este archivo no pasa por tsc.
import 'reflect-metadata';
import { Controller, Get, Module, Req } from '@nestjs/common';
import { NestFactory } from '@nestjs/core';
import { os } from '@orpc/server';

// Dato inventado (Ley 29733): nunca un celular real.
const CELULAR = '987654321';

// Spec 005 (CA-17): el guard global niega lo que no declara su acceso y lee esa declaración llamando al método sin
// petición (así lo hace con los controladores de oRPC). Cada método de la fixture sigue esa convención: sin `req`
// devuelve un procedimiento con la meta `acceso: 'publico'` (es un endpoint de prueba, no de negocio); con `req`
// (una petición real) ejecuta el comportamiento de siempre. Nada de la 003 se debilita: el 500 y los manejadores de
// proceso se prueban igual.
function procedimiento(nombre) {
  return os.meta({ acceso: 'publico' }).route({ method: 'GET', path: `/prueba/${nombre}` }).handler(() => ({}));
}

class PruebaController {
  vivo(req) {
    if (req === undefined) return procedimiento('vivo');
    return { vivo: true };
  }

  lanza(req) {
    if (req === undefined) return procedimiento('lanza');
    throw new Error(`No se pudo avisar al cliente ${CELULAR}`);
  }

  rechazo(req) {
    if (req === undefined) return procedimiento('rechazo');
    void Promise.reject(new TypeError(`Rechazo sin manejar del cliente ${CELULAR}`));
    return { programado: 'rechazo' };
  }

  excepcion(req) {
    if (req === undefined) return procedimiento('excepcion');
    setTimeout(() => {
      throw new RangeError(`Excepción sin capturar del cliente ${CELULAR}`);
    }, 10);
    return { programado: 'excepcion' };
  }
}

for (const metodo of ['vivo', 'lanza', 'rechazo', 'excepcion']) {
  const descriptor = Object.getOwnPropertyDescriptor(PruebaController.prototype, metodo);
  Get(metodo)(PruebaController.prototype, metodo, descriptor);
  Req()(PruebaController.prototype, metodo, 0);
}
Controller('prueba')(PruebaController);

const crearOriginal = NestFactory.create.bind(NestFactory);
NestFactory.create = (moduloRaiz, ...resto) => {
  class ModuloDePrueba {}
  Module({ imports: [moduloRaiz], controllers: [PruebaController] })(ModuloDePrueba);
  return crearOriginal(ModuloDePrueba, ...resto);
};
