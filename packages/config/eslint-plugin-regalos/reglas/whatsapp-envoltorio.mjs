import { dentroDe, fuenteDe, rutaDe } from '../util.mjs';

// ADR 0016 · WhatsApp: el cliente de Meta solo lo importa `enviarWhatsApp()`.
const PERMITIDO = ['packages/aplicacion/src/mensajeria/enviar-whatsapp.ts', 'packages/integraciones/src/meta'];
// Importaciones que se consideran «el cliente de Meta».
const CLIENTE_META = /(^@regalos\/integraciones\/meta(\/|$))|(\/meta\/(cliente|adaptador)[^/]*$)|(^(\.{1,2}\/)+meta\/?$)|(^@regalos\/integraciones\/(meta|whatsapp)$)/i;

export default {
  meta: {
    type: 'problem',
    docs: { description: 'El cliente de Meta/WhatsApp solo se importa desde enviarWhatsApp().' },
    schema: [],
    messages: {
      meta: 'Prohibido importar el cliente de Meta (`{{fuente}}`) fuera de `enviarWhatsApp()` (packages/aplicacion/src/mensajeria/enviar-whatsapp.ts).',
      exportacion: 'El cliente de Meta no se reexporta desde `@regalos/integraciones`: solo `enviarWhatsApp()` lo importa.',
    },
  },
  create(context) {
    const ruta = rutaDe(context);
    if (dentroDe(ruta, PERMITIDO)) return {};
    const revisar = (node) => {
      const fuente = fuenteDe(node);
      if (fuente && CLIENTE_META.test(fuente)) context.report({ node, messageId: 'meta', data: { fuente } });
    };
    return {
      ImportDeclaration: revisar,
      ImportExpression: revisar,
      ExportNamedDeclaration: (n) => n.source && revisar(n),
      ExportAllDeclaration: revisar,
    };
  },
};
