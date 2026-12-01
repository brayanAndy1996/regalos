import type { INestApplication } from '@nestjs/common';
import { DiscoveryService } from '@nestjs/core';
import { leerRutaMontada } from './acceso.guard.js';

/** Claves de Nest en los métodos que son rutas HTTP (`@Get`, `@Post`…). */
const RUTA_HTTP = 'path';
const METODO_HTTP = 'method';

type Manejador = (...args: unknown[]) => unknown;

/** Los métodos de un controlador que Nest monta como ruta HTTP, con la cadena de prototipos. */
function metodosDeRuta(controlador: object): Manejador[] {
  const metodos = new Set<Manejador>();
  for (let proto: object | null = Object.getPrototypeOf(controlador); proto !== null && proto !== Object.prototype; ) {
    for (const nombre of Object.getOwnPropertyNames(proto)) {
      const descriptor = Object.getOwnPropertyDescriptor(proto, nombre);
      const valor: unknown = descriptor?.value;
      if (typeof valor === 'function' && Reflect.hasMetadata(RUTA_HTTP, valor) && Reflect.hasMetadata(METODO_HTTP, valor)) {
        metodos.add(valor as Manejador);
      }
    }
    proto = Object.getPrototypeOf(proto) as object | null;
  }
  return [...metodos];
}

/**
 * Falla al arrancar si una ruta montada no declara su `acceso` en el contrato (spec 005, CA-17): el error nombra la
 * ruta. Con la app ya iniciada (los controladores instanciados) recorre cada ruta HTTP de cada controlador.
 */
export async function verificarAccesoDeLasRutas(app: INestApplication): Promise<void> {
  const sinDeclarar: string[] = [];
  for (const envoltorio of app.get(DiscoveryService).getControllers()) {
    const controlador: unknown = envoltorio.instance;
    if (typeof controlador !== 'object' || controlador === null) continue;
    for (const manejador of metodosDeRuta(controlador)) {
      const ruta = await leerRutaMontada(manejador, controlador);
      if (ruta.acceso === undefined) sinDeclarar.push(`${ruta.metodo} ${ruta.ruta}`);
    }
  }
  if (sinDeclarar.length > 0) {
    throw new Error(`Rutas montadas sin declarar su acceso en el contrato (publico o roles): ${sinDeclarar.join(', ')}`);
  }
}
