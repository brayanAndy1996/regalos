/** Fuente de la hora: la única forma de leerla en el dominio, la aplicación y la API (spec 005). */
export interface Reloj {
  ahora(): Date;
}

/** Reloj simulado de las pruebas: arranca en `inicio` y solo avanza con `avanzar`. */
export interface RelojSimulado extends Reloj {
  avanzar(milisegundos: number): void;
}

/** Reloj de producción: la hora real. */
export const relojDelSistema: Reloj = {
  ahora(): Date {
    return new Date();
  },
};

/** Reloj de pruebas que arranca en `inicio` y avanza con `avanzar(ms)`. */
export function relojSimulado(inicio: Date): RelojSimulado {
  let actual = inicio.getTime();
  return {
    ahora(): Date {
      return new Date(actual);
    },
    avanzar(milisegundos: number): void {
      actual += milisegundos;
    },
  };
}
