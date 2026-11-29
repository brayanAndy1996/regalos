# ADR 0011 · Autenticación: sesiones opacas en PostgreSQL, implementación propia mínima

- Estado: **aceptado** (puerta humana 2, 2026-11-29)
- Fecha: 2026-11-29 · Paso: 0.3

## Contexto

- RF-004: un usuario suspendido pierde el acceso **de inmediato**, aunque tenga sesión abierta.
- Roles de tienda (dueño, vendedor) y de plataforma (administrador, operador, repartidor). Un usuario pertenece a una sola tienda o a la plataforma.
- El cliente compra como invitado: no hay cuentas de cliente.
- El alcance es pequeño: usuario y contraseña. Sin redes sociales, sin correo ni SMS (costo).
- La app del repartidor usará las mismas sesiones.

## Opciones

| Criterio | A · Sesiones propias en la base | B · Better Auth (librería) | C · JWT con Passport | D · Servicio externo (Clerk, Auth0, Keycloak) |
| --- | --- | --- | --- | --- |
| Revocar al instante | Sí: se borra la fila | Sí, si se desactiva la caché de cookie | No, salvo lista de revocados consultada en cada petición (pierde su ventaja) | Depende; segundos o minutos |
| Encaja con contrato y envoltorios (ADR 0008, 0010) | Total: son tablas y rutas nuestras | Parcial: rutas y tablas propias de la librería, fuera del contrato | Total | No |
| Código propio en una zona delicada | ~300 líneas, nivel A | Poco | Medio | Mínimo |
| Funciones que no usaremos | Ninguna | Muchas (social, organizaciones, 2FA) | Pocas | Muchas |
| Costo y RAM | 0 | 0 | 0 | Pago por usuario, o ~500 MB (Keycloak) |
| Popular y estable | Patrón clásico | Muy activa (1.7), cambia rápido | Clásico | — |

## Decisión

**Opción A: sesiones opacas guardadas en PostgreSQL**, con primitivas de librerías probadas (no criptografía propia):

- Contraseñas con **argon2id** (`@node-rs/argon2`).
- Token de sesión aleatorio de 256 bits; en la base se guarda solo su hash SHA-256.
- Webs: cookie `__Host-sesion`, `HttpOnly`, `Secure`, `SameSite=Lax`. El proxy sirve la API bajo el mismo dominio de cada web (`/api/*`): no hay CORS. Peticiones que modifican exigen encabezado `Origin` válido.
- App: el mismo token en `Authorization: Bearer`, guardado en el almacén seguro del teléfono.
- **Cada petición** valida en una sola consulta: sesión vigente + usuario activo + tienda activa. Suspender a un usuario o a una tienda borra sus sesiones en la misma transacción.
- Permisos por rol declarados en cada ruta (guard); rol y tienda salen de la sesión.
- Límite de intentos de inicio de sesión por cuenta y por IP.
- Recuperación de contraseña sin correo ni SMS: el administrador (o el dueño, para su vendedor) genera un enlace de un solo uso y lo envía por WhatsApp.

## Consecuencias

- Es un módulo de nivel A: TDD, escenarios ocultos y ataque adversarial. La spec incluirá una lista de verificación de sesiones (OWASP ASVS).
- Una consulta por petición para validar la sesión: a esta escala es irrelevante.
- Si más adelante se quiere inicio con Google o cuentas de cliente, se evalúa migrar a Better Auth con un ADR nuevo.
- Por decidir en la puerta humana 2: identificador de inicio de sesión (celular o correo).
