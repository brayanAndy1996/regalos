import { z } from 'zod';
import { cargarConfig, ErrorConfig } from './cargar.js';
import { aplicarDefectos, type Entorno, esquemaEntorno } from './entorno.js';

// Este módulo llega al bundle de Next: nunca debe evaluarse ni usarse en el navegador (P6).
// La guarda va al evaluar el módulo y como primera instrucción de cada función exportada (H-19).
function asegurarServidor(): void {
  if ('window' in globalThis) {
    throw new Error('@regalos/config/web es solo de servidor');
  }
}

asegurarServidor();

export { ErrorConfig };

export interface ConfigWeb {
  entorno: Entorno;
  apiUrlInterna: string;
}

function esUrlHttp(valor: string): boolean {
  try {
    return ['http:', 'https:'].includes(new URL(valor).protocol);
  } catch {
    return false;
  }
}

export const esquemaWeb: z.ZodType<ConfigWeb, unknown> = z
  .preprocess(
    (fuente) => aplicarDefectos(fuente, ['API_URL_INTERNA'], { local: { API_URL_INTERNA: 'http://localhost:3000/api' } }),
    z.object({ ENTORNO: esquemaEntorno, API_URL_INTERNA: z.string().refine(esUrlHttp) }),
  )
  .transform((v) => ({ entorno: v.ENTORNO, apiUrlInterna: v.API_URL_INTERNA }));

export function cargarConfigWeb(
  fuente: Record<string, string | undefined> = process.env,
): Readonly<ConfigWeb> {
  asegurarServidor();
  return cargarConfig(esquemaWeb, fuente);
}

export interface ProcesoWeb {
  exit(codigo: number): never;
}

export function validarConfigWebAlArrancar(
  servicio: 'panel' | 'marketplace',
  proceso: ProcesoWeb = process,
): void {
  asegurarServidor();
  if (process.env.NEXT_RUNTIME !== 'nodejs') return;
  try {
    cargarConfigWeb();
  } catch (e) {
    if (!(e instanceof ErrorConfig)) throw e;
    // Sin `hora`: el lint prohíbe `new Date()`. Solo nombres de variables.
    process.stderr.write(
      `${JSON.stringify({ nivel: 'error', servicio, evento: 'config.invalida', variables: e.variables })}\n`,
    );
    proceso.exit(1);
  }
}
