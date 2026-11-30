import { z } from 'zod';
import { errores } from './errores.js';
import { rutaPara, rutaPublica } from './meta.js';

// ── Roles ──────────────────────────────────────────────────────────────

/** Roles de tienda: siempre con `tiendaId`. */
export const ROLES_DE_TIENDA = ['dueno', 'vendedor'] as const;
/** Roles de plataforma: nunca con `tiendaId` ni con `ContextoTienda`. */
export const ROLES_DE_PLATAFORMA = ['administrador', 'operador', 'repartidor'] as const;
export const ROLES = [...ROLES_DE_TIENDA, ...ROLES_DE_PLATAFORMA] as const;

export const Rol = z.enum(ROLES);
export type Rol = z.infer<typeof Rol>;
export type RolDeTienda = (typeof ROLES_DE_TIENDA)[number];
export type RolDePlataforma = (typeof ROLES_DE_PLATAFORMA)[number];

export function esRolDeTienda(rol: Rol): rol is RolDeTienda {
  return (ROLES_DE_TIENDA as readonly Rol[]).includes(rol);
}

export const EstadoUsuario = z.enum(['activo', 'suspendido', 'eliminado']);
export type EstadoUsuario = z.infer<typeof EstadoUsuario>;

// ── Celular ────────────────────────────────────────────────────────────

const LARGO_MAXIMO_CELULAR = 32;
const FORMATO_CELULAR = /^(?:\+?51)?(9\d{8})$/;

/**
 * Normaliza un celular peruano a `+519XXXXXXXX`. Admite dígitos, espacios y
 * guiones, con prefijo `+51` o `51` opcional (`987 654 321`, `+51987654321`,
 * `51 987-654-321`). Devuelve `null` si no es un celular peruano válido.
 */
export function normalizarCelular(texto: string): string | null {
  if (texto.length > LARGO_MAXIMO_CELULAR) return null;
  const compacto = texto.trim().replace(/[\s-]/g, '');
  const coincidencia = FORMATO_CELULAR.exec(compacto);
  return coincidencia ? `+51${coincidencia[1]}` : null;
}

/** Celular de entrada: se valida y se transforma a `+519XXXXXXXX`. El mensaje no repite el valor. */
export const Celular = z
  .string()
  .max(LARGO_MAXIMO_CELULAR)
  .transform((texto, ctx) => {
    const normalizado = normalizarCelular(texto);
    if (normalizado === null) {
      ctx.addIssue({ code: 'custom', message: 'Celular inválido.' });
      return z.NEVER;
    }
    return normalizado;
  });

/** Celular ya normalizado, como sale de la API. */
export const CelularNormalizado = z.string().regex(/^\+519\d{8}$/);

// ── Contraseña ─────────────────────────────────────────────────────────

/**
 * Sustituto UTF-16 suelto (U+D800 a U+DFFF sin su pareja): con la bandera `u`, un par
 * válido es un solo punto de código y no coincide. Equivale a `!texto.isWellFormed()`
 * (ES2024, fuera de la `lib` ES2023 del monorepo); la expresión corre igual en los
 * clientes que validan con este contrato (ADR 0021).
 */
const SUSTITUTO_SUELTO = /\p{Cs}/u;

/** `true` si la cadena es Unicode bien formado: se puede codificar en UTF-8 sin perder nada. */
function bienFormado(texto: string): boolean {
  return !SUSTITUTO_SUELTO.test(texto);
}

export const LARGO_MINIMO_CONTRASENA = 8;
export const LARGO_MAXIMO_CONTRASENA = 128;

/**
 * Contraseña de entrada (PA-1): cualquier carácter Unicode; se normaliza a NFC y
 * se cuentan puntos de código. Más de 128 → 400 de validación, sin llegar a
 * argon2. El tope de 512 unidades corta antes de normalizar. Una cadena mal
 * formada (sustituto UTF-16 suelto) → 400: al codificarla en UTF-8 se volvería
 * U+FFFD y dos contraseñas distintas darían el mismo hash (ADR 0021, H-46).
 * El mínimo y la lista de comunes los revisa el caso de uso (`CONTRASENA_DEBIL`).
 */
export const Contrasena = z
  .string()
  .max(512)
  .transform((texto, ctx) => {
    if (!bienFormado(texto)) {
      ctx.addIssue({ code: 'custom', message: 'La contraseña tiene caracteres no permitidos.' });
      return z.NEVER;
    }
    const nfc = texto.normalize('NFC');
    if ([...nfc].length > LARGO_MAXIMO_CONTRASENA) {
      ctx.addIssue({ code: 'custom', message: 'La contraseña es demasiado larga.' });
      return z.NEVER;
    }
    return nfc;
  });

// ── Identificadores y texto libre (ADR 0021) ───────────────────────────

/**
 * Identificador UUID del contrato. Se acepta en cualquier grafía y se normaliza a
 * minúsculas al validar: dos grafías del mismo id llegan iguales al caso de uso (H-39).
 * El tipo sigue siendo `string` y el esquema OpenAPI no cambia.
 */
export const Uuid = z.uuid().toLowerCase();

/** Caracteres de control (C0, DEL y C1): Postgres rechaza el NUL (22021) y ninguno es texto legible. */
const CONTROL = /\p{Cc}/u;

/**
 * Texto libre del contrato: sin espacios al borde, entre 1 y `largoMaximo` caracteres,
 * sin caracteres de control (NUL incluido) → 400 de validación, no 500 de la base (H-40),
 * y Unicode bien formado (sin sustitutos sueltos) → 400, no un U+FFFD guardado en
 * silencio (H-46). El mensaje no repite la entrada. La contraseña no usa este esquema
 * (PA-1: cualquier carácter), pero también exige Unicode bien formado.
 */
export function textoLibre(largoMaximo: number) {
  return z
    .string()
    .trim()
    .min(1)
    .max(largoMaximo)
    .refine((texto) => !CONTROL.test(texto) && bienFormado(texto), {
      message: 'El texto tiene caracteres no permitidos.',
    });
}

// ── Usuarios ───────────────────────────────────────────────────────────

const Id = Uuid;

export const UsuarioSesion = z.object({
  id: Id,
  nombre: z.string(),
  rol: Rol,
  tiendaId: Id.nullable(),
});
export type UsuarioSesion = z.infer<typeof UsuarioSesion>;

export const Usuario = UsuarioSesion.extend({
  celular: CelularNormalizado,
  estado: EstadoUsuario,
  tieneContrasena: z.boolean(),
});
export type Usuario = z.infer<typeof Usuario>;

/** `<PANEL_URL>/restablecer#<token>`: el token va en el fragmento (no llega a logs ni a `Referer`). */
const Enlace = z.url();

const PorId = z.object({ id: Id });
const SalidaUsuario = z.object({ usuario: Usuario });
const SalidaVacia = z.object({});

const TODOS: [Rol, ...Rol[]] = [...ROLES];
const GESTORES: [Rol, ...Rol[]] = ['dueno', 'administrador'];
const ACCION_SOBRE_USUARIO = {
  NO_ENCONTRADO: errores.NO_ENCONTRADO,
  ULTIMO_ADMINISTRADOR: errores.ULTIMO_ADMINISTRADOR,
};

// ── Rutas (prefijo /api/acceso) ────────────────────────────────────────

const ingresar = rutaPublica()
  .route({ method: 'POST', path: '/acceso/ingresar', summary: 'Ingresar con celular y contraseña' })
  .errors({
    CREDENCIALES_INVALIDAS: errores.CREDENCIALES_INVALIDAS,
    ACCESO_SUSPENDIDO: errores.ACCESO_SUSPENDIDO,
    DEMASIADOS_INTENTOS: errores.DEMASIADOS_INTENTOS,
  })
  // El celular no se valida aquí: uno malformado sigue el camino del hash ficticio (CA-2).
  .input(z.object({ celular: z.string().max(LARGO_MAXIMO_CELULAR), contrasena: Contrasena }))
  .output(z.object({ usuario: UsuarioSesion }));

const salir = rutaPara(...TODOS)
  .route({ method: 'POST', path: '/acceso/salir', summary: 'Cerrar la sesión actual' })
  .output(SalidaVacia);

const sesion = rutaPara(...TODOS)
  .route({ method: 'GET', path: '/acceso/sesion', summary: 'Usuario de la sesión actual' })
  .output(z.object({ usuario: UsuarioSesion }));

const cambiarContrasena = rutaPara(...TODOS)
  .route({ method: 'POST', path: '/acceso/contrasena', summary: 'Cambiar la contraseña' })
  .errors({
    CREDENCIALES_INVALIDAS: errores.CREDENCIALES_INVALIDAS,
    CONTRASENA_DEBIL: errores.CONTRASENA_DEBIL,
    DEMASIADOS_INTENTOS: errores.DEMASIADOS_INTENTOS,
  })
  .input(z.object({ actual: Contrasena, nueva: Contrasena }))
  .output(SalidaVacia);

const cerrarOtrasSesiones = rutaPara(...TODOS)
  .route({ method: 'POST', path: '/acceso/sesiones/cerrar-otras', summary: 'Cerrar mis otras sesiones' })
  .output(SalidaVacia);

const restablecer = rutaPublica()
  .route({ method: 'POST', path: '/acceso/restablecer', summary: 'Fijar la contraseña con un enlace' })
  .errors({ ENLACE_INVALIDO: errores.ENLACE_INVALIDO, CONTRASENA_DEBIL: errores.CONTRASENA_DEBIL })
  .input(z.object({ token: z.string().max(256), nueva: Contrasena }))
  .output(SalidaVacia);

const usuarios = {
  listar: rutaPara(...GESTORES)
    .route({ method: 'GET', path: '/acceso/usuarios', summary: 'Listar usuarios' })
    // Solo el administrador puede filtrar por tienda; un dueño que lo manda → PROHIBIDO.
    .input(z.object({ tiendaId: Id.optional() }))
    .output(z.object({ usuarios: z.array(Usuario) })),

  obtener: rutaPara(...GESTORES)
    .route({ method: 'GET', path: '/acceso/usuarios/{id}', summary: 'Obtener un usuario' })
    .errors({ NO_ENCONTRADO: errores.NO_ENCONTRADO })
    .input(PorId)
    .output(SalidaUsuario),

  crear: rutaPara(...GESTORES)
    .route({ method: 'POST', path: '/acceso/usuarios', summary: 'Crear un usuario y su enlace de activación' })
    .errors({
      CUPO_DE_ROL_LLENO: errores.CUPO_DE_ROL_LLENO,
      CELULAR_EN_USO: errores.CELULAR_EN_USO,
      NO_ENCONTRADO: errores.NO_ENCONTRADO,
    })
    .input(
      z
        .object({
          nombre: textoLibre(80),
          celular: Celular,
          rol: Rol,
          // Lo manda solo el administrador para un rol de tienda; el dueño usa la de su sesión.
          tiendaId: Id.optional(),
        })
        .refine((e) => esRolDeTienda(e.rol) || e.tiendaId === undefined, {
          message: 'Un rol de plataforma no lleva tienda.',
          path: ['tiendaId'],
        }),
    )
    .output(z.object({ usuario: Usuario, enlace: Enlace })),

  suspender: rutaPara(...GESTORES)
    .route({ method: 'POST', path: '/acceso/usuarios/{id}/suspender', summary: 'Suspender un usuario' })
    .errors(ACCION_SOBRE_USUARIO)
    .input(PorId)
    .output(SalidaUsuario),

  reactivar: rutaPara(...GESTORES)
    .route({ method: 'POST', path: '/acceso/usuarios/{id}/reactivar', summary: 'Reactivar un usuario' })
    .errors(ACCION_SOBRE_USUARIO)
    .input(PorId)
    .output(SalidaUsuario),

  eliminar: rutaPara(...GESTORES)
    .route({ method: 'POST', path: '/acceso/usuarios/{id}/eliminar', summary: 'Eliminar un usuario' })
    .errors(ACCION_SOBRE_USUARIO)
    .input(PorId)
    .output(SalidaUsuario),

  generarEnlace: rutaPara(...GESTORES)
    .route({ method: 'POST', path: '/acceso/usuarios/{id}/enlace', summary: 'Generar un enlace de restablecimiento' })
    .errors({ NO_ENCONTRADO: errores.NO_ENCONTRADO })
    .input(PorId)
    .output(z.object({ enlace: Enlace })),

  cerrarSesiones: rutaPara(...GESTORES)
    .route({ method: 'POST', path: '/acceso/usuarios/{id}/cerrar-sesiones', summary: 'Cerrar las sesiones de un usuario' })
    .errors(ACCION_SOBRE_USUARIO)
    .input(PorId)
    .output(SalidaVacia),
};

/** Contrato `acceso` (spec 005): 6 rutas propias y 8 de `usuarios`. */
export const acceso = {
  ingresar,
  salir,
  sesion,
  cambiarContrasena,
  cerrarOtrasSesiones,
  restablecer,
  usuarios,
};
