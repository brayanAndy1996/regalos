import { dentroDe, fuenteDe, rutaDe } from '../util.mjs';

// ADR 0008 / 0016 / 0019 · Aislamiento: la conexión y el esquema crudo solo existen dentro de `packages/db`;
// el resto usa los envoltorios `enTienda`, `enPublico` y `enPlataforma`.
// Spec 004: el constructor de `ContextoTienda` (`crearContextoTienda`) solo se importa en `packages/db`, en pruebas
// (`tests/**` y `**/test/**`) y en `apps/api/src/acceso` (guard de 005); `enPlataforma`, en la lista cerrada.
// Ambos se revisan también por espacio de nombres (`import * as db` → `db.crearContextoTienda`), desestructuración
// e `import()` dinámico, y por los caminos que llevan el módulo a otro nombre (spec 004, A-11): el módulo dinámico
// guardado (`const m = await import(…)`, `.then((m) => …)`), un alias (`const otro = db`) y la clave con plantilla
// (`db[\`enPlataforma\`]`). Una clave calculada (`db[nombre]`) puede ser cualquiera: se revisa como las dos.
// Spec 004, B-6: el módulo tampoco sale del acceso estático sin revisarse. `Reflect.get(db, 'x')` se revisa como
// `db.x`; el resto de una desestructuración (`const { ...resto } = db`) y el objeto que lo esparce
// (`const o = { ...db }`) quedan como alias; pasado como argumento a una función conocida se siguen los usos de su
// parámetro, y a cualquier otra cosa (o devuelto por un camino que no se sigue) se revisa como las dos.
const DENTRO_DE_DB = ['packages/db'];
// `pgTable` solo se llama en la casa de `tablaDeTienda` y `tablaGlobal`.
const CASA_DE_PGTABLE = 'packages/db/src/tablas.ts';
const CONTEXTO_TIENDA_AUTORIZADAS = ['apps/api/src/acceso'];
const CONEXION = new Set(['obtenerDb', 'obtenerPool', 'cerrarDb', 'urlBase']);
const PAQUETES_CLIENTE = /^(pg|postgres|drizzle-orm\/(node-postgres|postgres-js|pg-core|pglite)|@neondatabase\/serverless)(\/|$)/;
const PAQUETE_DB = /^@regalos\/db(\/|$)/;
const CONSTRUCTOR_TIENDA = 'crearContextoTienda';
const PLATAFORMA = 'enPlataforma';
// Spec 005 (ADR 0020, «Envoltorio: ESLint»): el envoltorio de acceso y sus constructores de contexto solo en los casos
// de uso de acceso, en `packages/db` y en pruebas. Los tipos (`ContextoAcceso`) se importan en cualquier carpeta.
const ACCESO = ['enAcceso', 'crearContextoAccesoGlobal', 'contextoAccesoDeTienda'];
const CARPETA_ACCESO = 'packages/aplicacion/src/acceso';

/** ¿Es un archivo de pruebas? `tests/**` o cualquier carpeta `test/`. */
function esPrueba(ruta) {
  return ruta.startsWith('tests/') || ruta.startsWith('test/') || ruta.includes('/test/');
}

function nombreDe(nodo) {
  if (!nodo) return undefined;
  if (nodo.type === 'Identifier') return nodo.name;
  if (nodo.type === 'Literal' && typeof nodo.value === 'string') return nodo.value;
  return undefined;
}

/** Texto de una plantilla sin `${…}` (`\`enPlataforma\``); `undefined` si tiene expresiones. */
function textoDePlantilla(nodo) {
  if (nodo?.type !== 'TemplateLiteral' || nodo.expressions.length > 0) return undefined;
  return nodo.quasis.map((q) => q.value.cooked ?? '').join('');
}

/** Nombre de la propiedad en `obj.x`, `obj['x']` u `obj[\`x\`]`; `undefined` si la clave se calcula. */
function propiedadDe(miembro) {
  if (!miembro.computed) return nombreDe(miembro.property);
  const p = miembro.property;
  if (p.type === 'Literal' && typeof p.value === 'string') return p.value;
  return textoDePlantilla(p);
}

/** ¿La clave de `obj[clave]` es calculada (ni identificador, ni literal, ni plantilla fija)? */
function claveCalculada(miembro) {
  return miembro.computed && propiedadDe(miembro) === undefined;
}

/** ¿El nodo es `import('@regalos/db')` o `await import('@regalos/db')`? */
function esImportDinamicoDeDb(nodo) {
  const n = nodo?.type === 'AwaitExpression' ? nodo.argument : nodo;
  if (n?.type !== 'ImportExpression') return false;
  const fuente = fuenteDe(n);
  return Boolean(fuente && PAQUETE_DB.test(fuente));
}

export default {
  meta: {
    type: 'problem',
    docs: {
      description:
        'La conexión a la base solo se importa dentro de packages/db; `pgTable` directo prohibido; `enPlataforma` y el constructor de `ContextoTienda` con lista cerrada; `enAcceso` y sus constructores solo en acceso, db y pruebas.',
    },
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
      acceso: '`{{nombre}}` solo se usa en packages/aplicacion/src/acceso, en packages/db y en pruebas: el resto usa los casos de uso de acceso.',
      contextoTienda:
        '`crearContextoTienda` solo se usa en packages/db, en pruebas y en apps/api/src/acceso (guard): el resto recibe un `ContextoTienda` ya construido.',
    },
  },
  defaultOptions: [],
  create(context) {
    const ruta = rutaDe(context);
    const sourceCode = context.sourceCode ?? context.getSourceCode();
    const opciones = context.options[0] ?? {};
    const autorizadas = [...DENTRO_DE_DB, ...(opciones.carpetasEnPlataforma ?? ['packages/aplicacion/src/plataforma'])];
    const enDb = dentroDe(ruta, DENTRO_DE_DB);
    const pgTablePermitido = ruta === CASA_DE_PGTABLE;
    const constructorPermitido = enDb || esPrueba(ruta) || dentroDe(ruta, CONTEXTO_TIENDA_AUTORIZADAS);
    const plataformaPermitida = dentroDe(ruta, autorizadas);
    const accesoPermitido = enDb || esPrueba(ruta) || dentroDe(ruta, [CARPETA_ACCESO]);
    /** Nombres locales de `import * as x from '@regalos/db'`. */
    const espacios = new Set();
    /** Nodos ya reportados como salida del módulo. */
    const salidas = new WeakSet();

    /** ¿El nodo es el módulo `@regalos/db` entero: un espacio de nombres, su alias o `import()`/`await import()`? */
    const esModuloDb = (nodo) => {
      if (!nodo) return false;
      if (nodo.type === 'Identifier') return espacios.has(nodo.name);
      if (nodo.type === 'AwaitExpression' && nodo.argument?.type === 'Identifier') return espacios.has(nodo.argument.name);
      if (nodo.type === 'TSAsExpression' || nodo.type === 'TSNonNullExpression' || nodo.type === 'TSSatisfiesExpression') {
        return esModuloDb(nodo.expression);
      }
      return esImportDinamicoDeDb(nodo);
    };

    /** Reporta si `nombre` es un valor de `@regalos/db` que este archivo no puede usar. */
    const vigilar = (node, nombre) => {
      if (nombre === CONSTRUCTOR_TIENDA && !constructorPermitido) context.report({ node, messageId: 'contextoTienda' });
      if (nombre === PLATAFORMA && !plataformaPermitida) {
        context.report({ node, messageId: 'plataforma', data: { lista: autorizadas.join(', ') } });
      }
      if (ACCESO.includes(nombre) && !accesoPermitido) context.report({ node, messageId: 'acceso', data: { nombre } });
    };

    /** Revisa un nodo contra cada nombre vigilado: cuando el módulo sale sin saberse qué nombre se usa. */
    const vigilarTodos = (node) => {
      for (const nombre of [CONSTRUCTOR_TIENDA, PLATAFORMA, ...ACCESO]) vigilar(node, nombre);
    };

    const revisar = (node) => {
      const fuente = fuenteDe(node);
      if (!fuente) return;
      if (!enDb && PAQUETES_CLIENTE.test(fuente)) context.report({ node, messageId: 'cliente', data: { fuente } });
      if (!enDb && /^(\.{1,2}\/).*\/db\/src\/conexion(\.js)?$/.test(fuente)) {
        context.report({ node, messageId: 'cliente', data: { fuente } });
      }
      if (!PAQUETE_DB.test(fuente) || !node.specifiers) return;
      const soloTipos = node.importKind === 'type' || node.exportKind === 'type';
      for (const s of node.specifiers) {
        if (s.type === 'ImportNamespaceSpecifier') {
          espacios.add(s.local.name);
          continue;
        }
        const n = nombreDe(s.imported) ?? nombreDe(s.local);
        if (!n) continue;
        if (!enDb && CONEXION.has(n)) context.report({ node: s, messageId: 'conexion', data: { nombre: n } });
        if (!soloTipos && s.importKind !== 'type' && s.exportKind !== 'type') vigilar(s, n);
      }
    };

    /** El módulo salió a un lugar que no se sigue: puede usarse cualquier nombre, se revisa como los dos. */
    const escapa = (node) => {
      // `export { db }` visita el mismo nodo como `local` y como `exported`: se reporta una vez.
      if (salidas.has(node)) return;
      salidas.add(node);
      vigilarTodos(node);
    };

    /** Revisa `obj.x`: el nombre si la clave es fija, los dos si se calcula. */
    const revisarMiembro = (miembro) => {
      if (claveCalculada(miembro)) escapa(miembro);
      else vigilar(miembro, propiedadDe(miembro));
    };

    /**
     * `{ crearContextoTienda, enPlataforma: p, ...resto }` tomado del módulo: revisa cada propiedad. El resto lleva
     * el módulo: si se conoce su variable (`variables`), se siguen sus usos; si no, queda como alias.
     */
    const revisarPatron = (patron, variables) => {
      for (const p of patron.properties) {
        if (p.type === 'RestElement') {
          const nombre = p.argument.type === 'Identifier' ? p.argument.name : undefined;
          const variable = nombre && variables?.find((v) => v.name === nombre);
          if (variable) revisarUsos(variable);
          else if (nombre && !variables) espacios.add(nombre);
          else escapa(p);
          continue;
        }
        if (p.type !== 'Property') continue;
        const miembro = { computed: p.computed, property: p.key };
        if (claveCalculada(miembro)) {
          vigilarTodos(p);
        } else vigilar(p, propiedadDe(miembro));
      }
    };

    /**
     * `const { crearContextoTienda } = db` o `= await import('@regalos/db')`; y `const m = await import(…)` u
     * `const otro = db`, que dejan el módulo con otro nombre.
     */
    const revisarDesestructuracion = (node) => {
      if (!node.init || !esModuloDb(node.init)) return;
      if (node.id?.type === 'ObjectPattern') revisarPatron(node.id);
      else if (node.id?.type === 'Identifier') espacios.add(node.id.name);
    };

    /** `import('@regalos/db').then((m) => …)` o `.then(({ enPlataforma }) => …)`. */
    const revisarThen = (node) => {
      const callee = node.callee;
      if (callee.type !== 'MemberExpression' || propiedadDe(callee) !== 'then' || !esImportDinamicoDeDb(callee.object)) return;
      const fn = node.arguments[0];
      if (fn?.type !== 'ArrowFunctionExpression' && fn?.type !== 'FunctionExpression') return;
      const param = fn.params[0];
      if (param?.type === 'Identifier') espacios.add(param.name);
      else if (param?.type === 'ObjectPattern') revisarPatron(param);
    };

    /** Usos de una variable que lleva el módulo: `x.nombre` se revisa; cualquier otro uso lo deja salir. */
    function revisarUsos(variable) {
      for (const ref of variable.references) {
        if (ref.init) continue;
        const id = ref.identifier;
        if (id.parent?.type === 'MemberExpression' && id.parent.object === id) revisarMiembro(id.parent);
        else escapa(id);
      }
    }

    /** Función a la que llama `callee`, si se sabe: una función en línea, una declaración o un `const` con una. */
    const funcionDe = (callee, scope) => {
      if (callee.type === 'ArrowFunctionExpression' || callee.type === 'FunctionExpression') return callee;
      if (callee.type !== 'Identifier') return undefined;
      let variable;
      for (let s = scope; s && !variable; s = s.upper) variable = s.set.get(callee.name);
      if (!variable || variable.defs.length !== 1 || variable.references.some((r) => r.isWrite() && !r.init)) return undefined;
      const def = variable.defs[0];
      if (def.type === 'FunctionName') return def.node;
      const init = def.type === 'Variable' && def.parent?.kind === 'const' ? def.node.init : undefined;
      return init?.type === 'ArrowFunctionExpression' || init?.type === 'FunctionExpression' ? init : undefined;
    };

    /** Clave fija de `Reflect.get(m, clave)`: un literal de texto o una plantilla sin `${…}`. */
    const claveFija = (nodo) => {
      if (nodo?.type === 'Literal' && typeof nodo.value === 'string') return nodo.value;
      return textoDePlantilla(nodo);
    };

    /** El módulo entra como argumento: `Reflect.get` con clave fija, o el parámetro que lo recibe; si no, los dos. */
    const revisarArgumentos = (node) => {
      const callee = node.callee;
      const esReflectGet =
        callee.type === 'MemberExpression' && nombreDe(callee.object) === 'Reflect' && propiedadDe(callee) === 'get';
      let tras = false;
      node.arguments.forEach((arg, i) => {
        if (arg.type === 'SpreadElement') {
          if (esModuloDb(arg.argument)) escapa(arg);
          tras = true;
          return;
        }
        if (!esModuloDb(arg)) return;
        if (esReflectGet && i === 0) {
          const clave = claveFija(node.arguments[1]);
          if (clave === undefined) escapa(node);
          else vigilar(node, clave);
          return;
        }
        // `import(…)` sin `await` es una promesa del módulo: no se sigue.
        const fn = !tras && arg.type !== 'ImportExpression' ? funcionDe(callee, sourceCode.getScope(node)) : undefined;
        let param = fn?.params[i];
        if (param?.type === 'AssignmentPattern') param = param.left;
        const variables = fn ? sourceCode.getDeclaredVariables(fn) : [];
        const variable = param?.type === 'Identifier' ? variables.find((v) => v.name === param.name) : undefined;
        if (variable) revisarUsos(variable);
        else if (param?.type === 'ObjectPattern') revisarPatron(param, variables);
        else escapa(arg);
      });
    };

    return {
      ImportDeclaration: revisar,
      ImportExpression: revisar,
      ExportNamedDeclaration: (n) => n.source && revisar(n),
      ExportAllDeclaration(node) {
        revisar(node);
        // `export * from '@regalos/db'` reexporta el constructor y `enPlataforma` con otro nombre de paquete.
        const fuente = fuenteDe(node);
        if (fuente && PAQUETE_DB.test(fuente)) {
          vigilarTodos(node);
        }
      },
      VariableDeclarator: revisarDesestructuracion,
      // `otro = db` o `otro = await import('@regalos/db')`: el alias se vigila igual.
      AssignmentExpression(node) {
        if (node.left.type === 'Identifier' && esModuloDb(node.right)) espacios.add(node.left.name);
        if (node.left.type === 'ObjectPattern' && esModuloDb(node.right)) revisarPatron(node.left);
      },
      MemberExpression(node) {
        if (esModuloDb(node.object)) revisarMiembro(node);
      },
      // `{ ...db }`: guardado en una variable queda como alias; en cualquier otro objeto o arreglo sale sin seguirse.
      SpreadElement(node) {
        if (!esModuloDb(node.argument)) return;
        const padre = node.parent;
        if (padre?.type === 'CallExpression' || padre?.type === 'NewExpression') return;
        const decl = padre?.parent;
        if (padre?.type === 'ObjectExpression' && decl?.type === 'VariableDeclarator' && decl.init === padre && decl.id.type === 'Identifier') {
          espacios.add(decl.id.name);
        } else escapa(node);
      },
      // El módulo devuelto, exportado o guardado en un arreglo, un objeto o una expresión sale sin seguirse.
      Identifier(node) {
        if (!espacios.has(node.name)) return;
        const p = node.parent;
        const sale =
          p.type === 'ArrayExpression' ||
          (p.type === 'Property' && p.value === node && p.parent.type === 'ObjectExpression') ||
          p.type === 'ReturnStatement' ||
          p.type === 'ExportDefaultDeclaration' ||
          (p.type === 'ExportSpecifier' && p.local === node && !p.parent.source) ||
          (p.type === 'ConditionalExpression' && p.test !== node) ||
          p.type === 'LogicalExpression' ||
          p.type === 'YieldExpression' ||
          (p.type === 'ArrowFunctionExpression' && p.body === node);
        if (sale) escapa(node);
      },
      NewExpression: revisarArgumentos,
      CallExpression(node) {
        revisarThen(node);
        revisarArgumentos(node);
        if (node.callee.type === 'Identifier' && node.callee.name === 'pgTable' && !pgTablePermitido) {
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
