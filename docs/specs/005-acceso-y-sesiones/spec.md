# 005 · Acceso y sesiones
Nivel: A · Estado: aprobada (2026-11-30) · Requerimientos: RF-002, RF-004, RF-006, RNF-12, CO-09 · ADR: 0008, 0010, 0011, 0019, 0020

## Objetivo

Que solo entre quien debe, con el rol que le toca, y que una sesión deje de servir en la petición siguiente a su suspensión, su eliminación o el cierre de su sesión.

## Alcance

- Tablas globales con RLS forzada: `usuarios` (UUID v7, `tienda_id` o nulo, `rol`, `nombre`, `celular`, hash, `estado` `activo|suspendido|eliminado`), `sesiones`, intentos de ingreso y enlaces de restablecimiento; `CHECK` que ata rol de tienda con `tienda_id` y cupo de RF-002 garantizado por la base.
- Roles con código: `dueno`, `vendedor` (de tienda); `administrador`, `operador`, `repartidor` (de plataforma, sin tienda).
- Ingreso con celular y contraseña (P8): celular peruano normalizado a `+519XXXXXXXX`; argon2id; token de sesión de 256 bits en la cookie `__Host-sesion`, solo su SHA-256 en la base (ADR 0011).
- Validación de cada petición en una sola consulta (sesión vigente, usuario activo, tienda activa) usando el `Reloj`; `Origin` exigido en las peticiones que modifican.
- Límite de intentos por celular y por IP; enlace de un solo uso para activar la cuenta y para restablecer la contraseña, que una persona envía por `wa.me`.
- Contrato `acceso` en `packages/contracts`: `ingresar`, `salir`, `sesion`, `cambiarContrasena`, `cerrarOtrasSesiones`, `restablecer` y `usuarios.{listar, obtener, crear, suspender, reactivar, eliminar, generarEnlace, cerrarSesiones}`; errores con nombre: `NO_AUTENTICADO` 401, `CREDENCIALES_INVALIDAS` 401, `PROHIBIDO` 403, `ACCESO_SUSPENDIDO` 403, `NO_ENCONTRADO` 404, `CUPO_DE_ROL_LLENO` 409, `CELULAR_EN_USO` 409, `ULTIMO_ADMINISTRADOR` 409, `CONTRASENA_DEBIL` 400, `ENLACE_INVALIDO` 400, `DEMASIADOS_INTENTOS` 429.
- Casos de uso en `packages/aplicacion/src/acceso`; guard en `apps/api/src/acceso`, único constructor de `ContextoTienda` y `ContextoPlataforma` (lint de 004); cada ruta del contrato declara `publico` o su lista de roles, y lo no declarado se niega.
- `tests/aislamiento` por HTTP: recorre el contrato y prueba toda ruta con identificador con la otra tienda.
- El plan fija en un ADR nuevo con qué envoltorio o rol de Postgres corren el ingreso y la validación (nunca fuera de un envoltorio, ADR 0019).

## Fuera de alcance

Pantallas de ingreso, restablecimiento y usuarios (las trae la primera spec de panel que las use); alta, suspensión y reactivación de tiendas y seed (007); token `Bearer` y app Expo (posterior al MVP); correo, SMS y 2FA; envío automático por la API de WhatsApp; borrado de datos personales de usuarios eliminados (026); credenciales y proxy de producción (027); permisos de las rutas de negocio (cada spec declara los suyos).

## Nivel de riesgo

1. Dinero o stock: no · no calcula montos ni toca stock.
2. Datos ajenos: sí · una sesión que sobrevive o un guard mal puesto da acceso a otra tienda o, con un rol de plataforma, a datos de clientes.
3. Invisible: sí · una sesión que no cae o un permiso de más no se ve en la pantalla.
4. Combinaciones o concurrencia: sí · 5 roles × rutas × estados de usuario y tienda; suspensión con peticiones en curso, altas simultáneas al cupo, dos usos del mismo enlace.
5. Costo externo o cliente real: no · el enlace lo envía una persona con `wa.me`, sin API de Meta.

Resultado → **A**: TDD, ocultos, adversarial, mutantes y revisión final del arquitecto.

## Criterios de aceptación

Datos inventados: T1 «Florería Rosa» `0192f0a0-0000-7000-8000-000000000001` y T2 «Peluches Amor» `…-000000000002`, ambas activas. Usuarios: Ana Inventada (dueño T1, `987654321`), Beto Inventado (vendedor T1, `987654322`), Carla Inventada (dueño T2, `987654323`), Dante Inventado (administrador, `987654324`), Elsa Inventada (operador, `987654325`), Fito Inventado (repartidor, `987654326`). Contraseña `clave-INVENTADA-123`; nueva `otra-CLAVE-456`; celular inexistente `987654399`; ataque `https://ataque.example`. Los tiempos corren con el `Reloj` simulado. Los valores marcados «PA-n» siguen la opción (a) que el usuario eligió el 2026-11-30 (Decisiones del usuario).

**Ingreso y sesión**

- **CA-1**: `ingresar` de Ana con `987 654 321`, `+51987654321` o `51 987-654-321` → 200 con `{ usuario: { id, nombre: "Ana Inventada", rol: "dueno", tiendaId: T1 } }` y `Set-Cookie: __Host-sesion=…; HttpOnly; Secure; SameSite=Lax; Path=/`, sin `Domain`; el token no aparece en el cuerpo ni en otro encabezado. Dos ingresos dan dos tokens distintos y ambos sirven.
- **CA-2** (sin enumeración): contraseña errada, celular inexistente o usuario eliminado → 401 `CREDENCIALES_INVALIDAS` con cuerpo idéntico y sin cookie; con el celular inexistente también corre argon2 (mediana de 20 intentos ≥ 50 % de la del celular existente).
- **CA-3**: Beto suspendido, o T1 `suspendida`, con la contraseña correcta → 403 `ACCESO_SUSPENDIDO` sin cookie; con la errada, la respuesta de CA-2.
- **CA-4**: `sesiones` guarda solo el SHA-256 del token; ninguna columna de ninguna tabla contiene el token; mandar como cookie el valor guardado → 401.
- **CA-5**: `sesion` con cookie válida → 200 con el usuario; sin cookie, con un carácter cambiado, con otro formato o tras `salir` → 401 `NO_AUTENTICADO`, mismo cuerpo, y la respuesta borra la cookie.
- **CA-6** (RF-004, cada vía): con una sesión abierta de Beto, la primera petición que empieza después de confirmar (a) Ana lo suspende, (b) Ana lo elimina, (c) T1 pasa a `suspendida` en la base, (d) Dante cierra sus sesiones, (e) Beto restablece con un enlace, (f) Beto cambia su contraseña desde otra sesión → 401 en `sesion` y en `usuarios.listar`. En (a), (b), (d) y (e) sus filas de `sesiones` se borran en la misma transacción.
- **CA-7** (PA-2): sesión de Ana sin uso 30 días + 1 s → 401; usada a diario, a los 90 días + 1 s del ingreso → 401. Sesión de Dante o Elsa sin uso 12 h + 1 s → 401; usada cada hora, a los 90 días + 1 s del ingreso → 401 (el tope de 90 días vale para los cinco roles).
- **CA-8**: `salir` borra esa sesión y la cookie; ese token → 401; las otras sesiones de Ana siguen. `cerrarOtrasSesiones` deja solo la actual.
- **CA-9**: `POST` con cookie válida y `Origin` `https://ataque.example` o sin `Origin` → 403 `PROHIBIDO` y nada cambia; un `GET` sin `Origin` funciona. El único origen admitido es la URL del panel de la config.

**Contraseñas e intentos**

- **CA-10** (PA-1): el hash empieza con `$argon2id$` con m ≥ 19456 KiB, t ≥ 2, p = 1; la misma contraseña en dos usuarios da hashes distintos. 7 caracteres o una de la lista de comunes (`12345678`, `contraseña`) → `CONTRASENA_DEBIL`; 8 caracteres con espacios y `ñ` → acepta; 129 caracteres → 400 sin calcular argon2, también en `ingresar`.
- **CA-11**: `cambiarContrasena` exige la actual; errada → 401 `CREDENCIALES_INVALIDAS` y cuenta como intento; correcta → cierra las demás sesiones y conserva la actual.
- **CA-12** (PA-3): 5 fallos seguidos para `987654321` → el 6.º, aun con la contraseña correcta, → 429 `DEMASIADOS_INTENTOS`; cuenta igual escrito `+51 987 654 321`; a los 15 min vuelve a entrar y un ingreso correcto reinicia el conteo. Con `987654399` la respuesta es la misma. 30 fallos desde una IP con celulares distintos → 429 para esa IP. Un `X-Forwarded-For` del cliente no cambia la IP contada. El conteo sobrevive a reiniciar la API.

**Enlaces**

- **CA-13**: `usuarios.crear` devuelve `{ usuario, enlace }` con `enlace` = `<URL del panel>/restablecer#<token>` (256 bits, solo su hash en la base, vence a las 24 h); hasta usarlo, el usuario no tiene contraseña (`ingresar` → CA-2). `restablecer` con token y nueva → fija la contraseña y cierra todas sus sesiones. Segundo uso, 24 h + 1 s, token alterado o enlace anterior a uno nuevo → 400 `ENLACE_INVALIDO` idéntico. Dos usos simultáneos → exactamente uno funciona.

**Roles y permisos**

- **CA-14** (RF-002): con Ana y Beto, crear otro dueño o vendedor en T1 → 409 `CUPO_DE_ROL_LLENO`; un suspendido ocupa cupo, un eliminado lo libera; dos `usuarios.crear` simultáneos de vendedor en T2 → uno 200 y otro 409. Un celular de otra tienda → 409 `CELULAR_EN_USO` sin nombrar tienda ni usuario.
- **CA-15** (RF-006, PA-4): cada rol × cada ruta según la matriz; lo no permitido → 403 `PROHIBIDO`. Para roles de tienda, la tienda sale de la sesión: un `tiendaId` en la entrada se rechaza. Nadie se suspende ni se elimina a sí mismo (403); el último administrador activo no se suspende ni se elimina (409 `ULTIMO_ADMINISTRADOR`).

| Ruta | Dueño | Vendedor | Administrador | Operador, repartidor |
| --- | --- | --- | --- | --- |
| `sesion`, `salir`, `cambiarContrasena`, `cerrarOtrasSesiones` | sí | sí | sí | sí |
| `usuarios.listar`, `usuarios.obtener` | su tienda | no | todos | no |
| `usuarios.crear` | vendedor de su tienda | no | cualquiera | no |
| `usuarios.{suspender, reactivar, eliminar, generarEnlace, cerrarSesiones}` | su vendedor | no | cualquiera | no |

- **CA-16** (CO-09 por HTTP): Carla con el id de Beto en `usuarios.obtener`, `suspender`, `reactivar`, `eliminar`, `generarEnlace` y `cerrarSesiones` → 404 `NO_ENCONTRADO`, estado y cuerpo iguales al de un id inexistente; Beto intacto; `usuarios.listar` trae solo T2. El arnés de `tests/aislamiento` cubre toda ruta con identificador del contrato.
- **CA-17** (cada punto de entrada): una prueba sobre la app montada recorre todas las rutas: sin declaración de acceso, falla con su nombre; toda ruta no pública sin sesión → 401. Públicas: `salud`, `ingresar` y `restablecer`. Un rol de plataforma nunca recibe `ContextoTienda`.

**Base y texto libre**

- **CA-18**: las tablas nuevas pasan la prueba del catálogo de 004 sin entrar en la lista de globales; `enTienda(T1)` lee solo usuarios de T1 (ni T2 ni plataforma) y ninguna fila de sesiones, intentos o enlaces; el hash → `42501` para `app_tienda`; `app_publico` no lee nada de esto; un dueño sin tienda o un administrador con tienda → `23514`.
- **CA-19**: los logs de ingreso, fallo, bloqueo, restablecimiento y alta no contienen el celular en ningún formato, la contraseña, el token, el enlace, el hash, el nombre ni la IP; un 400 de validación de `ingresar` o `usuarios.crear` no repite el celular ni la contraseña.
- **CA-20**: el job de mutantes de CI 2 corre sobre los archivos de acceso, muestra su puntaje y sale en rojo con uno bajo el umbral (comprobado una vez).

## Lista de verificación de sesiones (ASVS 4.0.3)

V2.1.1–2.1.2 y 2.1.7 → CA-10 · V2.2.1 → CA-12 · V2.3.1 y 2.5.6 → CA-13 · V2.5.4 → sin cuentas compartidas ni por defecto · V3.2.1–3.2.3 → CA-1, CA-4 · V3.3.1–3.3.3 → CA-7, CA-8, CA-11 · V3.4.1–3.4.4 → CA-1 · V4.2.2 → CA-9 · V4.1.1–4.1.3 y 4.2.1 → CA-15 a CA-17.

## Casos de oro que aplican

CO-09 por HTTP (CA-16); a nivel de base lo cubre 004.

## Escenarios ocultos y mutation testing

Ocultos (tester, del más dañino al menos): (1) sesión que sirve tras suspender, eliminar, salir, restablecer, cambiar contraseña o vencer, por cualquier ruta; (2) escalada: vendedor sobre el dueño, dueño que crea un administrador o usuarios en otra tienda, `rol` o `tiendaId` inyectados; (3) CO-09 por HTTP en toda ruta con identificador; (4) enumeración y fuerza bruta: respuestas y tiempos, variantes de formato del celular, IP falsificada; (5) tokens y enlaces: forjados, truncados, el hash usado como token, reusados, vencidos o simultáneos; (6) cupo de RF-002 con altas simultáneas.

Mutation testing sobre `packages/aplicacion/src/acceso/`, `apps/api/src/acceso/` y los archivos nuevos de `packages/db`: cobertura ≥ 90 % por archivo, mutantes muertos ≥ 80 %.

## Riesgos conocidos

- «De inmediato» es la petición que empieza después de confirmar el cambio; una ya validada termina. Aceptado: ninguna operación de 005 es larga.
- El bloqueo por celular deja que un tercero bloquee una cuenta conocida 15 min. Mitigación: es temporal y no revela si la cuenta existe.
- El enlace viaja por WhatsApp: quien lo vea primero lo usa. Mitigación: un uso, 24 h, en el fragmento `#` (no llega a logs ni a `Referer`) y cierra todas las sesiones al usarse.
- Detrás de Caddy, si el proxy no fija la IP, todos comparten una y el límite por IP bloquea a todos. El plan confía solo en el proxy; 027 lo comprueba.
- `CELULAR_EN_USO` revela a un dueño o administrador que un número ya tiene cuenta. Aceptado: el celular identifica el ingreso.
- `__Host-` exige `Secure`; en desarrollo por `http://localhost` los navegadores la aceptan. El plan lo verifica.
- La lista de contraseñas comunes es local y corta: no se consulta un servicio de filtraciones (costo y privacidad).
- `cerrarSesiones` (o `cerrarOtrasSesiones` del propio usuario) durante un ingreso en curso del mismo usuario deja viva la sesión nueva hasta su vigencia (PA-2) o hasta el siguiente cierre (ADV2-1, H-45). Pasa solo si la revalidación del ingreso llega después del cierre. Desde T22b el cierre toma la fila del usuario (ADR 0022), así que un ingreso que ya pasó la revalidación termina antes y su sesión se borra. Aceptado: lo que queda equivale a un ingreso posterior al cierre, y quien gestiona puede cerrar otra vez. Suspender o eliminar sí lo impide, porque el ingreso también revalida el estado (T18a).
- El formato `+519XXXXXXXX` de `celular` solo lo garantiza la aplicación: la base no lo exige con un `CHECK`. Uno guardado de otra forma (semilla o SQL a mano) hace que `usuarios.listar` dé 500 a toda su tienda (ADV2-10, H-47). Aceptado: los datos solo entran por la aplicación; se revisa cuando una spec agregue rutas de importación.

## Preguntas abiertas

Ninguna.

## Decisiones del usuario

- 2026-11-29 (P8, puerta humana 2): ingreso con celular y contraseña; se recupera con un enlace que envía el administrador por WhatsApp.
- 2026-11-30 (aprobación de la spec, opción (a) en las cinco):
  - **PA-1 · Contraseñas**: mínimo 8 caracteres, máximo 128, cualquier carácter, sin reglas de composición y rechazando una lista de comunes (NIST 800-63B). Descartadas: (b) mínimo 12 sin composición; (c) mínimo 8 con mayúscula, número y símbolo.
  - **PA-2 · Duración de la sesión**: tienda y repartidor, se cierra tras 30 días sin uso y a los 90 días del ingreso; administrador y operador, tras 12 h sin uso. Descartadas: (b) 30 y 90 días para todos; (c) 7 días fijos.
  - **PA-3 · Intentos fallidos**: 5 fallos seguidos por celular o 30 por IP en 15 min → espera de 15 min. Descartadas: (b) bloqueo hasta que el administrador lo libere; (c) espera creciente.
  - **PA-4 · Quién crea y administra cuentas**: el administrador crea dueños y cuentas de plataforma y administra a todos; el dueño crea, suspende, reactiva y elimina a su vendedor y le genera enlaces. Descartada: (b) solo el administrador.
  - **PA-5 · Revocar sesiones**: «salir», «cerrar mis otras sesiones» y, para dueño y administrador, «cerrar las sesiones de este usuario». Descartada: (b) lista de sesiones con dispositivo y cierre una por una.
- 2026-11-30 · **PA-2 (aclaración)**: el tope de 90 días desde el ingreso vale para todos los roles, también administrador y operador (que además se cierran tras 12 h sin uso).
