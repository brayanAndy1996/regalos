// Fixture de prueba (spec 003, T5): se precarga con `node --import` antes de `dist/main.js`.
// Reemplaza los métodos de PgBoss que usa el worker para que arranque sin Postgres:
// `start`, `createQueue` y `stop` resuelven (`start` abre un temporizador y `stop` lo cierra); `work` entrega un trabajo inventado al handler
// y después emite un `error` de pg-boss cuyo mensaje lleva un dato personal inventado.
import { PgBoss } from 'pg-boss';

// Datos inventados (Ley 29733).
export const TRABAJO_ID = '0b9e6a52-4f1c-4d7a-9b3e-2c8f5a1d7e64';
export const CELULAR = '987654321';

const proto = PgBoss.prototype;

// Como el pg-boss real (pool y sondeo), `start` deja un temporizador abierto que mantiene vivo
// el proceso hasta `stop` (T17): el worker no necesita latido propio.
const temporizadores = new WeakMap();

proto.start = async function start() {
  if (!temporizadores.has(this)) {
    temporizadores.set(
      this,
      setInterval(() => {}, 1000),
    );
  }
  return this;
};

proto.createQueue = async function createQueue() {};

proto.stop = async function stop() {
  clearInterval(temporizadores.get(this));
  temporizadores.delete(this);
};

proto.work = async function work(...args) {
  const handler = args.at(-1);
  setTimeout(async () => {
    await handler([{ id: TRABAJO_ID, name: args[0], data: { celular: CELULAR } }]);
    const error = Object.assign(new Error(`Conexión perdida al notificar a ${CELULAR}`), { code: '57P01' });
    this.emit('error', error);
  }, 50);
  return 'trabajador-simulado';
};
