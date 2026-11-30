// Fixture de prueba (spec 003, T5): se precarga después de `boss-simulado.mjs`.
// Cuando el worker ya registró su trabajador (es decir, ya terminó de arrancar), provoca un
// error no controlado cuyo mensaje lleva un dato personal inventado. El tipo se elige por el
// argumento del proceso: `--rechazo` (unhandledRejection) o `--excepcion` (uncaughtException).
import { PgBoss } from 'pg-boss';

const CELULAR = '987654321';
const modo = process.argv.includes('--excepcion') ? 'excepcion' : 'rechazo';

const proto = PgBoss.prototype;
const workSimulado = proto.work;

proto.work = async function work(...args) {
  const resultado = await workSimulado.apply(this, args);
  setTimeout(() => {
    if (modo === 'rechazo') {
      void Promise.reject(new TypeError(`Rechazo sin manejar del cliente ${CELULAR}`));
    } else {
      throw new RangeError(`Excepción sin capturar del cliente ${CELULAR}`);
    }
  }, 300);
  return resultado;
};
