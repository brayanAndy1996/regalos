// Spec 004 · T13 · Ronda adversarial 1: el arnés (`prepararBase`/`limpiarBase`) hace TRUNCATE de `tiendas` como
// superusuario; nada debe dejarlo correr con la configuración de producción. Sin base: corre con `test`.
// Datos inventados (Ley 29733): URLs de un servidor inexistente.
import { ErrorConfig, cargarConfig, esquemaPruebasDb } from '@regalos/config';
import { describe, expect, it } from 'vitest';

const URL_FALSA = (usuario: string) => `postgres://${usuario}:clave-inventada@base-inventada.invalid:5432/regalos`;

describe('T13 · arnés contra una base que no es de pruebas', () => {
  // Hallazgo A-12 (media): `esquemaPruebasDb` acepta `ENTORNO=produccion` y el arnés no comprueba el nombre ni el
  // entorno de la base antes de `TRUNCATE public.notas_prueba, public.tiendas` como admin (semilla.ts) ni de aplicar
  // `notas_prueba` como migrador: con las variables de producción a mano, `test:pg` borra las tiendas reales.
  // Causa raíz: falta rechazar `produccion` en `esquemaPruebasDb` (o en `configPruebas`/`limpiar`).
  it('la configuración de pruebas con ENTORNO=produccion se rechaza', () => {
    const cargar = () =>
      cargarConfig(esquemaPruebasDb, {
        ENTORNO: 'produccion',
        DATABASE_URL: URL_FALSA('regalos_app'),
        DATABASE_URL_COLA: URL_FALSA('regalos_cola'),
        DATABASE_URL_MIGRADOR: URL_FALSA('regalos_migrador'),
        DATABASE_URL_ADMIN: URL_FALSA('postgres'),
      });
    expect(cargar).toThrow(ErrorConfig);
  });
});
