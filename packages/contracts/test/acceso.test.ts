// Spec 005 · T8 · Contrato `acceso` (CA-1, CA-10 largo, CA-15, CA-17; plan, «Contratos»).
// Toda ruta del contrato declara su acceso, con los errores que le tocan; `Celular` y `Contrasena` acotan y
// normalizan sin repetir la entrada. Datos inventados (Ley 29733).
import { describe, expect, it } from 'vitest';
import {
  Celular,
  Contrasena,
  contrato,
  errorConNombre,
  errores,
  normalizarCelular,
  ROLES,
  ROLES_DE_PLATAFORMA,
  ROLES_DE_TIENDA,
  type CodigoError,
} from '../src/index.js';

// ── Recorrido del contrato ─────────────────────────────────────────────────────────────────────────────────────
interface Resultado {
  success: boolean;
  data?: unknown;
  error?: { issues: { message: string; path: PropertyKey[] }[] };
}
interface Esquema {
  safeParse(entrada: unknown): Resultado;
}
interface Procedimiento {
  nombre: string;
  metodo: string;
  ruta: string;
  acceso: unknown;
  errores: Record<string, { status?: number; message?: string }>;
  entrada: Esquema | undefined;
  salida: Esquema | undefined;
}

function esProcedimiento(valor: unknown): valor is { '~orpc': Record<string, unknown> } {
  return typeof valor === 'object' && valor !== null && '~orpc' in valor;
}

function recorrer(nodo: unknown, prefijo: string[] = []): Procedimiento[] {
  if (esProcedimiento(nodo)) {
    const def = nodo['~orpc'] as {
      route: { method?: string; path?: string };
      meta: { acceso?: unknown };
      errorMap: Procedimiento['errores'];
      inputSchema?: Esquema;
      outputSchema?: Esquema;
    };
    return [
      {
        nombre: prefijo.join('.'),
        metodo: def.route.method ?? 'POST',
        ruta: def.route.path ?? '',
        acceso: def.meta.acceso,
        errores: def.errorMap,
        entrada: def.inputSchema,
        salida: def.outputSchema,
      },
    ];
  }
  if (typeof nodo !== 'object' || nodo === null) return [];
  return Object.entries(nodo).flatMap(([clave, hijo]) => recorrer(hijo, [...prefijo, clave]));
}

const RUTAS = recorrer(contrato);
const porNombre = new Map(RUTAS.map((r) => [r.nombre, r]));

function ruta(nombre: string): Procedimiento {
  const r = porNombre.get(nombre);
  if (!r) throw new Error(`el contrato no tiene la ruta ${nombre}`);
  return r;
}

function entrada(nombre: string): Esquema {
  const e = ruta(nombre).entrada;
  if (!e) throw new Error(`la ruta ${nombre} no tiene entrada`);
  return e;
}

const T1 = '0192f0a0-0000-7000-8000-000000000001';
const ID_USUARIO = '0192f0a0-0000-7000-8000-0000000000b2';

const NOMBRES_ESPERADOS = [
  'salud',
  'acceso.ingresar',
  'acceso.salir',
  'acceso.sesion',
  'acceso.cambiarContrasena',
  'acceso.cerrarOtrasSesiones',
  'acceso.restablecer',
  'acceso.usuarios.listar',
  'acceso.usuarios.obtener',
  'acceso.usuarios.crear',
  'acceso.usuarios.suspender',
  'acceso.usuarios.reactivar',
  'acceso.usuarios.eliminar',
  'acceso.usuarios.generarEnlace',
  'acceso.usuarios.cerrarSesiones',
];
const PUBLICAS = ['salud', 'acceso.ingresar', 'acceso.restablecer'];
const DE_SESION = ['acceso.salir', 'acceso.sesion', 'acceso.cambiarContrasena', 'acceso.cerrarOtrasSesiones'];
const DE_USUARIOS = NOMBRES_ESPERADOS.filter((n) => n.startsWith('acceso.usuarios.'));

describe('contrato · inventario de rutas (CA-17)', () => {
  it('tiene exactamente las rutas de la spec: salud, 6 propias de acceso y 8 de usuarios', () => {
    expect(RUTAS.map((r) => r.nombre).sort()).toEqual([...NOMBRES_ESPERADOS].sort());
  });

  it('no hay dos rutas con el mismo método y path', () => {
    const claves = RUTAS.map((r) => `${r.metodo} ${r.ruta}`);
    expect(new Set(claves).size).toBe(claves.length);
  });

  it('toda ruta del contrato declara su acceso: ninguna sin meta (lo no declarado se niega)', () => {
    for (const r of RUTAS) {
      const valido = r.acceso === 'publico' || (Array.isArray(r.acceso) && r.acceso.length > 0);
      expect(valido, `${r.nombre} no declara acceso`).toBe(true);
    }
  });

  it('las públicas son salud, ingresar y restablecer, y solo ellas', () => {
    expect(RUTAS.filter((r) => r.acceso === 'publico').map((r) => r.nombre).sort()).toEqual([...PUBLICAS].sort());
  });

  it('las listas de roles son roles reales, sin repetir', () => {
    for (const r of RUTAS) {
      if (r.acceso === 'publico') continue;
      const roles = r.acceso as string[];
      expect(new Set(roles).size, `${r.nombre} repite roles`).toBe(roles.length);
      for (const rol of roles) expect(ROLES as readonly string[], `${r.nombre}: ${rol}`).toContain(rol);
    }
  });
});

describe('contrato · matriz de roles por ruta (CA-15, PA-4)', () => {
  it.each(DE_SESION)('%s: los cinco roles', (nombre) => {
    expect([...(ruta(nombre).acceso as string[])].sort()).toEqual([...ROLES].sort());
  });

  it.each(DE_USUARIOS)('%s: solo dueño y administrador (vendedor, operador y repartidor, no)', (nombre) => {
    expect([...(ruta(nombre).acceso as string[])].sort()).toEqual(['administrador', 'dueno']);
  });

  it('los roles de tienda son dueño y vendedor; los de plataforma, administrador, operador y repartidor', () => {
    expect([...ROLES_DE_TIENDA]).toEqual(['dueno', 'vendedor']);
    expect([...ROLES_DE_PLATAFORMA]).toEqual(['administrador', 'operador', 'repartidor']);
    expect([...ROLES].sort()).toEqual(['administrador', 'dueno', 'operador', 'repartidor', 'vendedor']);
  });
});

describe('contrato · métodos y paths (HTTP)', () => {
  it('lo que solo lee es GET y lo que modifica es POST', () => {
    const lecturas = ['salud', 'acceso.sesion', 'acceso.usuarios.listar', 'acceso.usuarios.obtener'];
    for (const r of RUTAS) {
      expect(r.metodo, r.nombre).toBe(lecturas.includes(r.nombre) ? 'GET' : 'POST');
    }
  });

  it('toda ruta con identificador cuelga de /acceso/usuarios/{id}; son exactamente las seis de CO-09', () => {
    const conId = RUTAS.filter((r) => r.ruta.includes('{id}'));
    expect(conId.map((r) => r.nombre).sort()).toEqual(
      [
        'acceso.usuarios.obtener',
        'acceso.usuarios.suspender',
        'acceso.usuarios.reactivar',
        'acceso.usuarios.eliminar',
        'acceso.usuarios.generarEnlace',
        'acceso.usuarios.cerrarSesiones',
      ].sort(),
    );
    for (const r of conId) expect(r.ruta.startsWith('/acceso/usuarios/{id}'), r.nombre).toBe(true);
  });

  it('el identificador de usuario es un UUID: lo demás se rechaza antes de llegar al caso de uso', () => {
    for (const r of RUTAS.filter((x) => x.ruta.includes('{id}'))) {
      expect(entrada(r.nombre).safeParse({ id: ID_USUARIO }).success, r.nombre).toBe(true);
      expect(entrada(r.nombre).safeParse({ id: 'no-es-uuid' }).success, r.nombre).toBe(false);
      expect(entrada(r.nombre).safeParse({}).success, r.nombre).toBe(false);
    }
  });
});

describe('contrato · errores con nombre (ADR 0010)', () => {
  const ESTADOS: Record<CodigoError, number> = {
    NO_AUTENTICADO: 401,
    CREDENCIALES_INVALIDAS: 401,
    PROHIBIDO: 403,
    ACCESO_SUSPENDIDO: 403,
    NO_ENCONTRADO: 404,
    CUPO_DE_ROL_LLENO: 409,
    CELULAR_EN_USO: 409,
    ULTIMO_ADMINISTRADOR: 409,
    CONTRASENA_DEBIL: 400,
    ENLACE_INVALIDO: 400,
    DEMASIADOS_INTENTOS: 429,
  };

  it('son los once de la spec, cada uno con su estado y un mensaje fijo', () => {
    expect(Object.keys(errores).sort()).toEqual(Object.keys(ESTADOS).sort());
    for (const [codigo, estado] of Object.entries(ESTADOS)) {
      const e = errores[codigo as CodigoError];
      expect(e.status, codigo).toBe(estado);
      expect(e.message.length, codigo).toBeGreaterThan(0);
    }
  });

  it('ningún mensaje nombra tiendas, usuarios ni celulares, ni lleva datos de ejemplo', () => {
    for (const [codigo, e] of Object.entries(errores)) {
      expect(e.message, codigo).not.toMatch(/\d{6,}|\+51|Florería|Peluches|Inventad[ao]|@|https?:/i);
    }
  });

  it.each(Object.keys(ESTADOS) as CodigoError[])('errorConNombre(%s) sale con su código, estado y mensaje', (codigo) => {
    const e = errorConNombre(codigo);
    expect(e.code).toBe(codigo);
    expect(e.status).toBe(ESTADOS[codigo]);
    expect(e.message).toBe(errores[codigo].message);
    expect(e.defined).toBe(true);
  });

  it('toda ruta no pública puede dar NO_AUTENTICADO 401 y PROHIBIDO 403; las públicas, PROHIBIDO (Origin)', () => {
    for (const r of RUTAS) {
      expect(r.errores.PROHIBIDO?.status, `${r.nombre} PROHIBIDO`).toBe(403);
      if (r.acceso === 'publico') expect(r.errores, r.nombre).not.toHaveProperty('NO_AUTENTICADO');
      else expect(r.errores.NO_AUTENTICADO?.status, `${r.nombre} NO_AUTENTICADO`).toBe(401);
    }
  });

  it.each([
    ['acceso.ingresar', ['CREDENCIALES_INVALIDAS', 'ACCESO_SUSPENDIDO', 'DEMASIADOS_INTENTOS']],
    ['acceso.cambiarContrasena', ['CREDENCIALES_INVALIDAS', 'CONTRASENA_DEBIL', 'DEMASIADOS_INTENTOS']],
    ['acceso.restablecer', ['ENLACE_INVALIDO', 'CONTRASENA_DEBIL']],
    ['acceso.usuarios.obtener', ['NO_ENCONTRADO']],
    ['acceso.usuarios.crear', ['CUPO_DE_ROL_LLENO', 'CELULAR_EN_USO', 'NO_ENCONTRADO']],
    ['acceso.usuarios.suspender', ['NO_ENCONTRADO', 'ULTIMO_ADMINISTRADOR']],
    ['acceso.usuarios.reactivar', ['NO_ENCONTRADO', 'ULTIMO_ADMINISTRADOR']],
    ['acceso.usuarios.eliminar', ['NO_ENCONTRADO', 'ULTIMO_ADMINISTRADOR']],
    ['acceso.usuarios.cerrarSesiones', ['NO_ENCONTRADO', 'ULTIMO_ADMINISTRADOR']],
    ['acceso.usuarios.generarEnlace', ['NO_ENCONTRADO']],
  ] as const)('%s declara sus errores propios', (nombre, codigos) => {
    for (const codigo of codigos) expect(ruta(nombre).errores[codigo]?.status, `${nombre} ${codigo}`).toBe(errores[codigo].status);
  });
});

// ── Celular ─────────────────────────────────────────────────────────────────────────────────────────────────────
describe('Celular y normalizarCelular (CA-1)', () => {
  it.each([
    '987654321',
    '987 654 321',
    '987-654-321',
    '+51987654321',
    '+51 987 654 321',
    '51987654321',
    '51 987-654-321',
    '  987654321  ',
    '+51 987-654 321',
  ])('«%s» → +51987654321', (texto) => {
    expect(normalizarCelular(texto)).toBe('+51987654321');
    expect(Celular.safeParse(texto)).toMatchObject({ success: true, data: '+51987654321' });
  });

  it.each([
    ['vacío', ''],
    ['solo espacios', '   '],
    ['8 dígitos', '98765432'],
    ['10 dígitos', '9876543210'],
    ['no empieza con 9', '887654321'],
    ['otro país', '+52987654321'],
    ['prefijo repetido', '+5151987654321'],
    ['con letras', '98765432a'],
    ['con paréntesis', '(987) 654 321'],
    ['con puntos', '987.654.321'],
    ['con 0 inicial', '0987654321'],
    ['más de 32 caracteres', `987654321${' '.repeat(30)}`],
    ['dígitos de otra escritura', '٩٨٧٦٥٤٣٢١'],
    ['fijo de Lima', '012345678'],
  ])('rechaza %s', (_motivo, texto) => {
    expect(normalizarCelular(texto)).toBeNull();
    expect(Celular.safeParse(texto).success).toBe(false);
  });

  it('el mensaje de rechazo no repite el valor que llegó', () => {
    const r = Celular.safeParse('987654399x');
    expect(r.success).toBe(false);
    const texto = JSON.stringify(r.error?.issues ?? []);
    expect(texto).not.toContain('987654399');
  });

  it('no es una cadena: se rechaza sin lanzar', () => {
    for (const valor of [undefined, null, 987654321, {}, ['987654321']]) {
      expect(Celular.safeParse(valor).success).toBe(false);
    }
  });
});

// ── Contraseña ──────────────────────────────────────────────────────────────────────────────────────────────────
describe('Contrasena (PA-1, CA-10)', () => {
  const NFD_N = 'ñ'; // «ñ» descompuesta: 2 unidades, 1 punto de código tras NFC

  it('acepta cualquier carácter: espacios, ñ y símbolos; la contraseña corta pasa (el mínimo es del caso de uso)', () => {
    for (const valor of ['clave-INVENTADA-123', 'otra clave con ñ y ¡!', 'abc', '        ', 'contraseña']) {
      expect(Contrasena.safeParse(valor), valor).toMatchObject({ success: true, data: valor.normalize('NFC') });
    }
  });

  it('128 puntos de código sí; 129, no (también con acentos y emojis, que cuentan como uno)', () => {
    expect(Contrasena.safeParse('a'.repeat(128)).success).toBe(true);
    expect(Contrasena.safeParse('a'.repeat(129)).success).toBe(false);
    expect(Contrasena.safeParse('ñ'.repeat(128)).success).toBe(true);
    expect(Contrasena.safeParse('ñ'.repeat(129)).success).toBe(false);
    expect(Contrasena.safeParse('😀'.repeat(128)).success).toBe(true);
    expect(Contrasena.safeParse('😀'.repeat(129)).success).toBe(false);
  });

  it('se normaliza a NFC antes de contar: 128 «ñ» descompuestas caben; 129, no', () => {
    const cabe = Contrasena.safeParse(NFD_N.repeat(128));
    expect(cabe.success).toBe(true);
    expect(cabe.data).toBe('ñ'.repeat(128));
    expect(Contrasena.safeParse(NFD_N.repeat(129)).success).toBe(false);
  });

  it('el mismo texto en NFC y en NFD da el mismo valor', () => {
    expect(Contrasena.parse(`contrase${NFD_N}a-123`)).toBe(Contrasena.parse('contraseña-123'));
  });

  it('más de 512 unidades se corta antes de normalizar, aunque normalizado cupiera', () => {
    expect(Contrasena.safeParse('a'.repeat(512)).success).toBe(false); // 512 puntos > 128
    expect(Contrasena.safeParse(NFD_N.repeat(256)).success).toBe(false); // 512 unidades, 256 puntos > 128
    expect(Contrasena.safeParse('a'.repeat(513)).success).toBe(false);
    expect(Contrasena.safeParse('a'.repeat(100_000)).success).toBe(false);
  });

  it('el rechazo no repite la contraseña', () => {
    const r = Contrasena.safeParse(`clave-INVENTADA-${'x'.repeat(200)}`);
    expect(r.success).toBe(false);
    const texto = JSON.stringify(r.error?.issues ?? []);
    expect(texto).not.toContain('clave-INVENTADA');
  });

  it('no es una cadena: se rechaza sin lanzar', () => {
    for (const valor of [undefined, null, 12345678, {}]) expect(Contrasena.safeParse(valor).success).toBe(false);
  });
});

// ── Entradas de las rutas ───────────────────────────────────────────────────────────────────────────────────────
describe('entradas de las rutas (CA-10 largo, CA-15)', () => {
  const larga = 'a'.repeat(129);

  it('ingresar: 129 caracteres de contraseña → rechazo de validación, sin llegar al caso de uso', () => {
    expect(entrada('acceso.ingresar').safeParse({ celular: '987654321', contrasena: larga }).success).toBe(false);
    expect(entrada('acceso.ingresar').safeParse({ celular: '987654321', contrasena: 'a'.repeat(128) }).success).toBe(true);
  });

  it('ingresar: un celular malformado pasa a argon2 con hash ficticio (CA-2): no se valida aquí, solo se acota', () => {
    for (const celular of ['abc', '12345', '+52987654321', '987654399']) {
      expect(entrada('acceso.ingresar').safeParse({ celular, contrasena: 'clave-INVENTADA-123' }).success, celular).toBe(true);
    }
    expect(entrada('acceso.ingresar').safeParse({ celular: '9'.repeat(33), contrasena: 'clave-INVENTADA-123' }).success).toBe(false);
    expect(entrada('acceso.ingresar').safeParse({ celular: '987654321' }).success).toBe(false);
  });

  it('ingresar: no normaliza el celular (lo hace el caso de uso con normalizarCelular)', () => {
    const r = entrada('acceso.ingresar').safeParse({ celular: '987 654 321', contrasena: 'clave-INVENTADA-123' });
    expect(r.data).toMatchObject({ celular: '987 654 321' });
  });

  it('cambiarContrasena: actual y nueva con el mismo tope', () => {
    const e = entrada('acceso.cambiarContrasena');
    expect(e.safeParse({ actual: 'clave-INVENTADA-123', nueva: 'otra-CLAVE-456' }).success).toBe(true);
    expect(e.safeParse({ actual: larga, nueva: 'otra-CLAVE-456' }).success).toBe(false);
    expect(e.safeParse({ actual: 'clave-INVENTADA-123', nueva: larga }).success).toBe(false);
    expect(e.safeParse({ nueva: 'otra-CLAVE-456' }).success).toBe(false);
  });

  it('restablecer: token de hasta 256 caracteres y la nueva contraseña acotada', () => {
    const e = entrada('acceso.restablecer');
    expect(e.safeParse({ token: 'x'.repeat(43), nueva: 'otra-CLAVE-456' }).success).toBe(true);
    expect(e.safeParse({ token: 'x'.repeat(256), nueva: 'otra-CLAVE-456' }).success).toBe(true);
    expect(e.safeParse({ token: 'x'.repeat(257), nueva: 'otra-CLAVE-456' }).success).toBe(false);
    expect(e.safeParse({ token: 'x'.repeat(43), nueva: larga }).success).toBe(false);
    expect(e.safeParse({ nueva: 'otra-CLAVE-456' }).success).toBe(false);
  });

  it('usuarios.listar: tiendaId opcional y UUID', () => {
    const e = entrada('acceso.usuarios.listar');
    expect(e.safeParse({}).success).toBe(true);
    expect(e.safeParse({ tiendaId: T1 }).success).toBe(true);
    expect(e.safeParse({ tiendaId: 'no-es-uuid' }).success).toBe(false);
  });

  describe('usuarios.crear', () => {
    const e = () => entrada('acceso.usuarios.crear');
    const base = { nombre: 'Beto Inventado', celular: '987 654 322', rol: 'vendedor' };

    it('normaliza el celular y recorta el nombre', () => {
      const r = e().safeParse({ ...base, nombre: '  Beto Inventado  ' });
      expect(r.success).toBe(true);
      expect(r.data).toMatchObject({ nombre: 'Beto Inventado', celular: '+51987654322', rol: 'vendedor' });
    });

    it('el nombre va de 1 a 80 caracteres', () => {
      expect(e().safeParse({ ...base, nombre: 'a'.repeat(80) }).success).toBe(true);
      expect(e().safeParse({ ...base, nombre: 'a'.repeat(81) }).success).toBe(false);
      expect(e().safeParse({ ...base, nombre: '' }).success).toBe(false);
      expect(e().safeParse({ ...base, nombre: '   ' }).success).toBe(false);
    });

    it('rechaza un celular inválido, un rol desconocido y campos que faltan', () => {
      expect(e().safeParse({ ...base, celular: '12345' }).success).toBe(false);
      expect(e().safeParse({ ...base, rol: 'superusuario' }).success).toBe(false);
      expect(e().safeParse({ ...base, rol: undefined }).success).toBe(false);
      expect(e().safeParse({ nombre: 'Beto Inventado', rol: 'vendedor' }).success).toBe(false);
    });

    it('un rol de plataforma nunca lleva tiendaId; uno de tienda puede llevarlo (lo manda el administrador)', () => {
      for (const rol of ROLES_DE_PLATAFORMA) {
        expect(e().safeParse({ ...base, rol }).success, rol).toBe(true);
        expect(e().safeParse({ ...base, rol, tiendaId: T1 }).success, `${rol} con tiendaId`).toBe(false);
      }
      for (const rol of ROLES_DE_TIENDA) {
        expect(e().safeParse({ ...base, rol, tiendaId: T1 }).success, rol).toBe(true);
      }
      expect(e().safeParse({ ...base, tiendaId: 'no-es-uuid' }).success).toBe(false);
    });

    it('el rechazo no repite el celular ni el nombre', () => {
      const r = e().safeParse({ ...base, celular: '98765439x', nombre: '' });
      expect(r.success).toBe(false);
      const texto = JSON.stringify(r.error?.issues ?? []);
      expect(texto).not.toContain('98765439');
    });
  });

  it('las salidas llevan el usuario con rol y tienda y nunca el hash ni el token', () => {
    const usuario = {
      id: ID_USUARIO,
      nombre: 'Beto Inventado',
      rol: 'vendedor',
      tiendaId: T1,
      celular: '+51987654322',
      estado: 'activo',
      tieneContrasena: true,
    };
    const crear = ruta('acceso.usuarios.crear').salida;
    const bueno = crear?.safeParse({ usuario, enlace: 'https://panel.inventada.example/restablecer#token-inventado' });
    expect(bueno?.success).toBe(true);
    // Un usuario con un celular sin normalizar o un enlace que no es URL no sale.
    expect(crear?.safeParse({ usuario: { ...usuario, celular: '987654322' }, enlace: 'https://panel.inventada.example/x' }).success).toBe(false);
    expect(crear?.safeParse({ usuario, enlace: 'no-es-url' }).success).toBe(false);
    const sesion = ruta('acceso.sesion').salida;
    const salida = sesion?.safeParse({ usuario: { id: ID_USUARIO, nombre: 'Beto Inventado', rol: 'vendedor', tiendaId: T1, hash: 'x' } });
    expect(salida?.success).toBe(true);
    expect(JSON.stringify(salida?.data)).not.toContain('hash');
  });
});
