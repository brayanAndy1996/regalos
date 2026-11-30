// Spec 004 · T5 · CA-11 (tipo): un literal `{ tiendaId }` no compila como `ContextoTienda`.
// Lo compila test/contexto.tipos.test.ts con tsc y las opciones del paquete: si la marca nominal
// desaparece, cada `@ts-expect-error` sobra y tsc falla con TS2578. Datos inventados: T1 de la spec.
import type { ContextoPlataforma, ContextoTienda, Tx } from '../../src/index.js';
import { crearContextoPlataforma, crearContextoTienda, enPlataforma, enPublico, enTienda } from '../../src/index.js';

const T1 = '0192f0a0-0000-7000-8000-000000000001';

// @ts-expect-error un literal no es un ContextoTienda: falta la marca
export const literal: ContextoTienda = { tiendaId: T1 };

const mismaForma = { tiendaId: T1 } as const;
// @ts-expect-error un objeto con la misma forma tampoco lo es
export const desdeVariable: ContextoTienda = mismaForma;

// @ts-expect-error un literal no es un ContextoPlataforma
export const plataformaLiteral: ContextoPlataforma = { origen: 'worker' };

// @ts-expect-error un ContextoPlataforma no sirve donde se pide un ContextoTienda
export const cruzado: ContextoTienda = crearContextoPlataforma('worker');

// @ts-expect-error un ContextoTienda no sirve donde se pide un ContextoPlataforma
export const cruzado2: ContextoPlataforma = crearContextoTienda(T1);

export function soloLectura(ctx: ContextoTienda): void {
  // @ts-expect-error tiendaId es de solo lectura
  ctx.tiendaId = T1;
}

export async function usos(tx: Tx): Promise<void> {
  // @ts-expect-error enTienda exige un ContextoTienda construido, no un literal
  await enTienda({ tiendaId: T1 }, async () => 1);
  // @ts-expect-error enPlataforma exige un ContextoPlataforma construido, no un literal
  await enPlataforma({ origen: 'worker' }, async () => 1);
  // @ts-expect-error enTienda no acepta un ContextoPlataforma
  await enTienda(crearContextoPlataforma('worker'), async () => 1);

  // Lo correcto compila y conserva el tipo del resultado.
  const n: number = await enTienda(crearContextoTienda(T1), async (t) => (t === tx ? 1 : 2));
  const s: string = await enPlataforma(crearContextoPlataforma('worker'), async () => 'ok');
  const b: boolean = await enPublico(async () => true);
  void [n, s, b];
}
