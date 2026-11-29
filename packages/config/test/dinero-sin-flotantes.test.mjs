import regla from '../eslint-plugin-regalos/reglas/dinero-sin-flotantes.mjs';
import { nuevoProbador } from './ayuda-eslint.mjs';

nuevoProbador().run('dinero-sin-flotantes', regla, {
  valid: [
    // Corregido: la aritmética pasa por el módulo de dinero.
    { code: "import { sumar } from '@regalos/dominio'; const total = sumar(a, b);", filename: 'packages/aplicacion/src/pedidos/total.ts' },
    { code: 'const n = parseInt(texto, 10);', filename: 'packages/aplicacion/src/x.ts' },
    // Dentro de dominio/dinero sí se permite la aritmética con enteros.
    { code: 'const d = (montoCentimos * pb + 9999) / 10000;', filename: 'packages/dominio/src/dinero/descuento.ts' },
    { code: 'const total = cantidad * 3;', filename: 'packages/aplicacion/src/x.ts' },
  ],
  invalid: [
    { code: 'const precio = parseFloat(texto);', filename: 'packages/aplicacion/src/x.ts', errors: [{ messageId: 'flotante' }] },
    { code: 'const s = total.toFixed(2);', filename: 'apps/api/src/x.ts', errors: [{ messageId: 'flotante' }] },
    { code: 'const c = 1050 as Centimos;', filename: 'apps/api/src/x.ts', errors: [{ messageId: 'marca' }] },
    { code: 'const c = <Centimos>1050;', filename: 'apps/api/src/x.ts', errors: [{ messageId: 'marca' }] },
    { code: 'const total = precioCentimos * 1.18;', filename: 'packages/aplicacion/src/x.ts', errors: [{ messageId: 'aritmetica' }] },
    { code: 'const mitad = linea.totalCentimos / 2;', filename: 'packages/aplicacion/src/x.ts', errors: [{ messageId: 'aritmetica' }] },
    { code: 'monto *= descuento;\nmontoCentimos *= 2;', filename: 'packages/aplicacion/src/x.ts', errors: [{ messageId: 'aritmetica' }] },
  ],
});
