import { dentroDe, fuenteDe, rutaDe } from '../util.mjs';

// ADR 0008 / 0016 · Aislamiento: la conexión y el esquema crudo solo existen dentro de `packages/db`;
// el resto usa los envoltorios `enTienda`, `enPublico` y `enPlataforma`.
const DENTRO_DE_DB = ['packages/db'];
const CONEXION = new Set(['obtenerDb', 'obtenerPool', 'cerrarDb', 'urlBase']);
const PAQUETES_CLIENTE = /^(pg|postgres|drizzle-orm\/(node-postgres|postgres-js|pg-core|pglite)|@neondatabase\/serverless)(\/|$)/;
const PAQUETE_DB = /^@regalos\/db(\/|$)/;

export default {
  meta: {
    type: 'problem',
    docs: { description: 'La conexión a la base solo se importa dentro de packages/db; `pgTable` directo prohibido; `enPlataforma` con lista cerrada.' },
    schema: [
      {
        type: 'object',
        properties: { carpetasEnPlataforma: { type: 'array', items: { type: 'string' } } },
        additionalProperties: false,
      },
    ],
    messages: {
      cliente: 'Prohibido importar `{{fuente}}` fuera de packages/db: toda consulta va dentro de `enTienda`, `enPublico` o `enPlataforma`.',
      conexion: 'Prohibido importar `{{nombre}}` fuera de packages/db: la conexión sin envoltorio no se usa; usa `enTienda`, `enPublico` o `enPlataforma`.',
      pgTable: 'Prohibido `pgTable` directo: usa `tablaDeTienda` o `tablaGlobal`.',
      plataforma: '`enPlataforma` solo se usa en carpetas autorizadas ({{lista}}).',
    },
  },
  defaultOptions: [],
  create(context) {
    const ruta = rutaDe(context);
    const opciones = context.options[0] ?? {};
    const autorizadas = [...DENTRO_DE_DB, ...(opciones.carpetasEnPlataforma ?? ['packages/aplicacion/src/plataforma'])];
    const enDb = dentroDe(ruta, DENTRO_DE_DB);
    const revisar = (node) => {
      const fuente = fuenteDe(node);
      if (!fuente) return;
      if (!enDb && PAQUETES_CLIENTE.test(fuente)) context.report({ node, messageId: 'cliente', data: { fuente } });
      if (!enDb && PAQUETE_DB.test(fuente) && node.specifiers) {
        for (const s of node.specifiers) {
          const n = s.imported?.name ?? s.imported?.value;
          if (n && CONEXION.has(n)) context.report({ node: s, messageId: 'conexion', data: { nombre: n } });
        }
      }
      if (!enDb && /^(\.{1,2}\/).*\/db\/src\/conexion(\.js)?$/.test(fuente)) {
        context.report({ node, messageId: 'cliente', data: { fuente } });
      }
      if (PAQUETE_DB.test(fuente) && node.specifiers && !dentroDe(ruta, autorizadas)) {
        for (const s of node.specifiers) {
          if ((s.imported?.name ?? s.imported?.value) === 'enPlataforma') {
            context.report({ node: s, messageId: 'plataforma', data: { lista: autorizadas.join(', ') } });
          }
        }
      }
    };
    return {
      ImportDeclaration: revisar,
      ImportExpression: revisar,
      ExportNamedDeclaration: (n) => n.source && revisar(n),
      ExportAllDeclaration: revisar,
      CallExpression(node) {
        if (node.callee.type === 'Identifier' && node.callee.name === 'pgTable') {
          context.report({ node, messageId: 'pgTable' });
        }
        if (
          node.callee.type === 'Identifier' &&
          node.callee.name === 'require' &&
          node.arguments[0]?.type === 'Literal' &&
          typeof node.arguments[0].value === 'string' &&
          !enDb &&
          PAQUETES_CLIENTE.test(node.arguments[0].value)
        ) {
          context.report({ node, messageId: 'cliente', data: { fuente: node.arguments[0].value } });
        }
      },
    };
  },
};
