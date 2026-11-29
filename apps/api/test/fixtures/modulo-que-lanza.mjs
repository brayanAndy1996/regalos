// Fixture de prueba (spec 003, T5): se precarga con `node --import` antes de `dist/main.js`.
// Envuelve el módulo raíz que `main.ts` pasa a NestFactory.create y le agrega un controlador
// que lanza errores con un dato personal inventado. Así la prueba ejercita el arranque real
// (logger, adaptador de Nest, manejadores de proceso) sin tocar el código de producción.
// JavaScript plano: los decoradores se aplican a mano porque este archivo no pasa por tsc.
import 'reflect-metadata';
import { Controller, Get, Module } from '@nestjs/common';
import { NestFactory } from '@nestjs/core';

// Dato inventado (Ley 29733): nunca un celular real.
const CELULAR = '987654321';

class PruebaController {
  vivo() {
    return { vivo: true };
  }

  lanza() {
    throw new Error(`No se pudo avisar al cliente ${CELULAR}`);
  }

  rechazo() {
    void Promise.reject(new TypeError(`Rechazo sin manejar del cliente ${CELULAR}`));
    return { programado: 'rechazo' };
  }

  excepcion() {
    setTimeout(() => {
      throw new RangeError(`Excepción sin capturar del cliente ${CELULAR}`);
    }, 10);
    return { programado: 'excepcion' };
  }
}

for (const metodo of ['vivo', 'lanza', 'rechazo', 'excepcion']) {
  const descriptor = Object.getOwnPropertyDescriptor(PruebaController.prototype, metodo);
  Get(metodo)(PruebaController.prototype, metodo, descriptor);
}
Controller('prueba')(PruebaController);

const crearOriginal = NestFactory.create.bind(NestFactory);
NestFactory.create = (moduloRaiz, ...resto) => {
  class ModuloDePrueba {}
  Module({ imports: [moduloRaiz], controllers: [PruebaController] })(ModuloDePrueba);
  return crearOriginal(ModuloDePrueba, ...resto);
};
