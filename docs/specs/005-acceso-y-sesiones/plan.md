# 005 · Plan

## Archivos (crear / modificar)

| Ruta | Rol | Qué |
| --- | --- | --- |
| `packages/contracts/src/{acceso,errores,meta}.ts`, `salud.ts`, `index.ts` | arquitecto | Contrato `acceso`, errores con nombre, declaración de acceso por ruta (`salud` pasa a `publico`) |
| `packages/dominio/src/tiempo/reloj.ts`, `src/index.ts` | backend | `Reloj { ahora(): Date }`, `relojDelSistema`, `relojSimulado(inicio)` con `avanzar(ms)` |
| `packages/db/migraciones/0003_acceso.sql`, `meta/` | backend | `app_acceso`, cuatro tablas, políticas y permisos (ADR 0020) |
| `packages/db/src/{acceso,contexto,envoltorios,index}.ts`, `stryker.config.mjs` | backend | Tablas Drizzle (`tablaGlobal`), `ContextoAcceso`, `enAcceso`; Stryker suma `acceso.ts` |
| `packages/aplicacion/src/acceso/**`, `package.json`, `vitest.config.ts`, `vitest.pg.config.ts`, `stryker.config.mjs` | backend | Casos de uso, reglas (contraseña y lista de comunes, política de sesión, intentos), tokens y argon2 |
| `apps/api/src/acceso/**`, `src/{app,main,app.module}.ts`, `package.json`, `vitest*.config.ts`, `stryker.config.mjs` | backend | Guard, `Origin`, cookie, controladores; `crearApp({ config, reloj, log })` para montar en pruebas |
| `packages/config/src/esquemas.ts`, campos del logger, `eslint-plugin-regalos/reglas/aislamiento-db.mjs` | devops | `PANEL_URL`, `API_PROXY_CONFIABLE`; campos `usuarioId`, `rol`, `motivo`; lint de `enAcceso` |
| `infra/compose.dev.yml`, `.github/workflows/ci-completo.yml`, `scripts/ci-mutantes.sh`, `turbo.json`, `pnpm-lock.yaml` | devops | Variables, `test:pg` y mutantes de los paquetes nuevos |
| `packages/{db,aplicacion,contracts,config}/test/**`, `apps/api/test/**`, `tests/aislamiento/**`, `tests/e2e/acceso-cookie.spec.ts` | tester | Pruebas visibles |

## Contratos (tipos, endpoints, tablas)

Código en `packages/contracts/src/acceso.ts` (T1). Prefijo `/api/acceso`. Toda ruta no pública puede dar `NO_AUTENTICADO` 401 y `PROHIBIDO` 403 (cuerpo `{ code, message }` con mensaje fijo, sin `data`).

| Ruta | Método y path | Acceso | Entrada → salida | Errores propios |
| --- | --- | --- | --- | --- |
| `ingresar` | POST `/ingresar` | `publico` | `{ celular: string ≤ 32, contrasena }` → `{ usuario: UsuarioSesion }` | `CREDENCIALES_INVALIDAS`, `ACCESO_SUSPENDIDO`, `DEMASIADOS_INTENTOS` |
| `salir` | POST `/salir` | los 5 roles | `{}` → `{}` | — |
| `sesion` | GET `/sesion` | los 5 | → `{ usuario: UsuarioSesion }` | — |
| `cambiarContrasena` | POST `/contrasena` | los 5 | `{ actual, nueva }` → `{}` | `CREDENCIALES_INVALIDAS`, `CONTRASENA_DEBIL`, `DEMASIADOS_INTENTOS` |
| `cerrarOtrasSesiones` | POST `/sesiones/cerrar-otras` | los 5 | `{}` → `{}` | — |
| `restablecer` | POST `/restablecer` | `publico` | `{ token: string ≤ 256, nueva }` → `{}` | `ENLACE_INVALIDO`, `CONTRASENA_DEBIL` |
| `usuarios.listar` | GET `/usuarios` | dueño, administrador | `{ tiendaId? }` → `{ usuarios: Usuario[] }` | — |
| `usuarios.obtener` | GET `/usuarios/{id}` | dueño, administrador | → `{ usuario }` | `NO_ENCONTRADO` |
| `usuarios.crear` | POST `/usuarios` | dueño, administrador | `{ nombre ≤ 80, celular: Celular, rol, tiendaId? }` → `{ usuario, enlace }` | `CUPO_DE_ROL_LLENO`, `CELULAR_EN_USO`, `NO_ENCONTRADO` |
| `usuarios.{suspender,reactivar,eliminar,cerrarSesiones}` | POST `/usuarios/{id}/<accion>` | dueño, administrador | → `{ usuario }` (`cerrarSesiones` → `{}`) | `NO_ENCONTRADO`, `ULTIMO_ADMINISTRADOR` |
| `usuarios.generarEnlace` | POST `/usuarios/{id}/enlace` | dueño, administrador | → `{ enlace }` | `NO_ENCONTRADO` |

- `UsuarioSesion = { id, nombre, rol, tiendaId: uuid | null }`; `Usuario = UsuarioSesion & { celular, estado, tieneContrasena }`. `Rol = 'dueno' | 'vendedor' | 'administrador' | 'operador' | 'repartidor'`.
- `Celular` (zod): dígitos, espacios, guiones y prefijo `+51` o `51` opcional → `+519XXXXXXXX`; se exporta `normalizarCelular(texto): string | null` para `ingresar`.
- `Contrasena` (zod): `max(512)` antes de todo, luego NFC y ≤ 128 puntos de código; si no, 400 de validación sin calcular argon2. El mínimo y la lista de comunes dan `CONTRASENA_DEBIL` en el caso de uso.
- `meta.ts`: `oc.$meta<MetaAcceso>({})` con `rutaPublica()` y `rutaPara(...roles)`; `MetaAcceso = { acceso?: 'publico' | Rol[] }`. Toda ruta del contrato se construye con uno de los dos.
- Tablas (`0003_acceso.sql`, timestamps `timestamptz` escritos por la aplicación con la hora del `Reloj`, **sin `DEFAULT`**; los únicos defaults son `id DEFAULT uuidv7()` y `usuarios.estado DEFAULT 'activo'`, ver «Quién escribe cada columna al insertar» en ADR 0020): `usuarios (id uuidv7, tienda_id, rol, nombre, celular, hash_contrasena null, estado default 'activo', creado_en, actualizado_en)` con `CHECK` rol↔tienda, índice único parcial `(tienda_id, rol) WHERE estado <> 'eliminado' AND tienda_id IS NOT NULL` y `(celular) WHERE estado <> 'eliminado'`; `sesiones (id, usuario_id, token_hash bytea único, creada_en, ultimo_uso_en, vence_inactividad_en, vence_en)`; `intentos_ingreso (clave bytea pk, fallos, ventana_desde, bloqueado_hasta)`; `enlaces_acceso (id, usuario_id, token_hash bytea único, tipo, creado_en, vence_en)`.
- Variables (`esquemaApi`): `PANEL_URL` (obligatoria en producción; `http://localhost:3001` local) y `API_PROXY_CONFIABLE` (lista de IP o CIDR, vacía por defecto).

## Decisiones y alternativas descartadas

- **Rol y envoltorio**: ADR 0020 (`app_acceso`, `enAcceso` global o de tienda).
- **Acceso declarado en el contrato** (meta), no en `apps/api`: una sola fuente, el arquitecto la revisa al planificar y los clientes la ven. El guard es global: lee la meta del procedimiento montado; si una ruta montada no la tiene, la app no arranca y nombra la ruta; lo no declarado se niega. Descartado: mapa o decoradores en `apps/api` (se desfasan del contrato).
- **Orden de `ingresar`**: acotar (zod) → normalizar → **reservar el intento** de celular e IP con un incremento atómico en su propia transacción → si hay bloqueo, 429 sin argon2 → argon2 contra el hash del usuario no eliminado o contra un hash ficticio calculado al arrancar (inexistente, eliminado, sin contraseña o celular malformado) → errada 401; correcta y suspendido o tienda suspendida 403 → éxito: reinicia el conteo del celular y crea la sesión en una transacción.
- **Intentos (PA-3)**: ventana de 15 min desde el primer fallo; 5 por celular, 30 por IP; bloqueo de 15 min; clave SHA-256 de `celular:+519…` o `ip:<ip>` (IPv6 por /64). IP = `req.ip` con `trust proxy` = `API_PROXY_CONFIABLE`: sin lista, `X-Forwarded-For` no cuenta.
- **Tokens**: 32 bytes de `crypto.randomBytes` en base64url (43 caracteres); se guarda SHA-256 en `bytea`; otro formato → 401 o `ENLACE_INVALIDO` sin consultar.
- **Contraseñas (PA-1)**: argon2id de `@node-rs/argon2`, m = 19456, t = 2, p = 1; NFC antes de contar y de hashear; lista local de comunes comparada en minúsculas.
- **Sesión (PA-2)**: inactividad de 30 d (dueño, vendedor, repartidor) o 12 h (administrador, operador) y `vence_en` = ingreso + 90 d para los cinco roles, también administrador y operador (aclaración de PA-2 del 2026-11-30). Cookie `__Host-sesion=…; HttpOnly; Secure; SameSite=Lax; Path=/; Max-Age` hasta `vence_en`; todo 401 la borra con `Max-Age=0`.
- **`Origin`**: todo método distinto de GET, HEAD y OPTIONS (también `ingresar` y `restablecer`) exige el origen exacto de `PANEL_URL`, antes de leer el cuerpo. Los webhooks futuros declararán su excepción en su spec.
- **Enlaces**: `<PANEL_URL>/restablecer#<token>`, 24 h; crear o generar uno borra los anteriores del usuario; usarlo es `DELETE … RETURNING` y en la misma transacción fija el hash, borra todas las sesiones y el conteo del celular.
- **Usuarios (PA-4)**: suspender borra sesiones; eliminar borra sesiones y enlaces y deja al usuario invisible (`NO_ENCONTRADO`); a uno mismo → 403; último administrador con `SELECT … FOR UPDATE` de los administradores activos. Un dueño que manda `tiendaId` → 403; el administrador con rol de tienda sin `tiendaId`, o de plataforma con él → 400 de validación.
- **Orden de candados (T22d)**: ADR 0022. El usuario va primero; después sus sesiones, enlaces e intentos (IP antes que celular). Las bajas toman al objetivo y a los administradores por `id`. argon2 corre fuera de la transacción y se vuelve a comprobar con el candado tomado.
- **Logs (CA-19)**: eventos `acceso.ingreso`, `acceso.fallo`, `acceso.bloqueo`, `acceso.restablecimiento`, `acceso.alta` solo con `usuarioId`, `rol` y `motivo`; el filtro de errores de la API no repite la entrada en un 400.
- **Columnas al insertar (arquitecto, 2026-11-30, antes de T10)**: `INSERT` de `app_acceso` en `usuarios` = `(tienda_id, rol, nombre, celular, creado_en, actualizado_en)`; `id`, `estado` y `hash_contrasena` los pone la base (`uuidv7()`, `'activo'`, `NULL`); ninguna marca de tiempo tiene default (sale del `Reloj`; omitirla → `23502`). Descartado: `DEFAULT now()` en las marcas (rompe la regla del `Reloj` y las pruebas con reloj simulado). Pruebas de T5 que el tester ajusta: `packages/db/test/acceso-permisos.pg.test.ts` L53 (lista de `INSERT` suma `creado_en`, `actualizado_en`), L91-92 y L102 (base del `INSERT` con las dos marcas, valor `AHORA` en vez de `now()`), L239-253 (el alta pasa las marcas con `AHORA` y comprueba que quedan iguales a `AHORA`, no solo `IS NOT NULL`), L361 (fuera de la lista quedan solo `id`, `hash_contrasena`, `estado`); `packages/db/test/acceso-tablas.pg.test.ts` L217 y L264 (el alta pasa las dos marcas; sin ellas da `23502` y no el `23505` esperado). Se sugiere sumar: `column_default` de `usuarios` (`id` → `uuidv7()`, `estado` → `'activo'`, marcas → `NULL`) y un alta sin `creado_en` → `23502`.
- **Confirmadas por el orquestador (2026-11-30)**: cuatro decisiones que el arquitecto tomó sin preguntar quedan confirmadas como decisiones técnicas del arquitecto, no de negocio: `ingresar` y `restablecer` exigen `Origin`; un dueño que manda `tiendaId` recibe 403; un enlace nuevo invalida los anteriores; las contraseñas se normalizan a NFC.

## Riesgos

- **Leer la meta en `@orpc/nest`**: T2 lo comprueba primero; si no se puede, lo escala al arquitecto (plan B: decorador por método con el procedimiento del contrato y prueba que los compara).
- **Tiempos de CA-2**: el hash ficticio usa los mismos parámetros; la prueba mide medianas, no valores sueltos.
- **`__Host-` en `http://localhost`**: una prueba E2E en Chromium a través del panel (rewrite `/api`) comprueba que la cookie queda y sirve.
- **IP compartida**: detrás del rewrite de Next o de Caddy sin lista, todos comparten IP; las pruebas HTTP van directo a la API y 027 fija la lista.
- **Concurrencia**: cupo (índice único), enlace (`DELETE … RETURNING`), último administrador (`FOR UPDATE`), intentos (incremento antes de argon2): cada una con prueba de llamadas simultáneas.
- **Entrada hostil**: cookie acotada en largo, dos `__Host-sesion` → 401; `tiendaId`, `rol` o campos extra inyectados (zod estricto).
- **Lockfile**: solo devops lo escribe.

## Mutation testing (local y CI 2)

Stryker con `concurrency: 1`, `break: 80` y cobertura ≥ 90 % por archivo sobre `packages/aplicacion/src/acceso/**`, `apps/api/src/acceso/**` y `packages/db/src/{acceso,contexto,envoltorios}.ts`, con el runner de `test:pg`. `scripts/ci-mutantes.sh` ya descubre `apps/*` y `packages/*`; `timeout-minutes` sale de la medida local (≥ 1.5×). CA-20 se comprueba una vez subiendo el umbral por línea de comando.

## Checklist de la fábrica

- [x] Datos de otra tienda → `enAcceso` de tienda con RLS; `enTienda` lee solo `usuarios` de su tienda; `tests/aislamiento` por HTTP
- [ ] Dinero, stock, WhatsApp o Meta (el enlace va por `wa.me` a mano), colas, archivos → no
- [x] Fechas → `timestamptz`, hora del `Reloj` como parámetro (nunca `now()`), vigencias `[inicio, fin)`
- [x] Datos personales → inventados; logs solo con `usuarioId`, `rol` y `motivo`
- [x] Entrada de afuera → zod acota antes de normalizar; cookie y `Origin` acotados; ronda adversarial
- [x] Permisos sobre tabla ajena → `tiendas (id, estado)` solo lectura; columnas y peor valor en ADR 0020; una prueba `42501` por columna fuera de la lista
- [x] Conexiones reutilizadas y `fn(tx)` → cierre de ADR 0019 y comprobación antes del `COMMIT` también de `app.ambito`; prueba que contamina y mira el uso siguiente
- [x] Siembra → el arnés de 004 (falla en `produccion`)
- [x] Regla de texto → el lint de `enAcceso` es aviso; la barrera son los permisos y políticas de `app_acceso` (catálogo y `pg_policies`)
- [x] Variables → `PANEL_URL` y `API_PROXY_CONFIABLE` solo en `packages/config`; sin secretos nuevos
- [x] Base → solo agrega rol, tablas y políticas (expandir)
