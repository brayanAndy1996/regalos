
## T11c · Prueba de 429 sin argon2 con hash real (tester)

- Cambio: `packages/aplicacion/test/acceso/intentos.pg.test.ts`, la prueba «el 429 no calcula argon2…» siembra a Ana con `hashReal(CONTRASENA)` (m=19456, t=2) y comprueba que la mediana del fallo supera 5 ms antes de comparar con la del 429.
- Comando (Postgres propio, `COMPOSE_PROJECT_NAME=regalos-t11c-005`, puerto 55432, migraciones aplicadas): `pnpm --filter @regalos/aplicacion test:pg`, 3 corridas seguidas.
- Salida: corrida 1, 2 y 3: `Test Files 9 passed (9)`, `Tests 179 passed (179)`. Sin flaky.
- `pnpm lint` en la raíz y `pnpm typecheck` en `packages/aplicacion`: en verde.

## T14c · Prueba inestable de CA-5 (tester)

- Causa: `s.token.replaceAll('-', '+')` en `packages/aplicacion/test/acceso/sesiones.pg.test.ts` no altera el token cuando no contiene `-` (≈ 52 % de los tokens de 32 bytes en base64url) y el candidato era el token válido.
- Cambio: ese candidato pasa a base64 estándar con relleno `=` (siempre distinto) y se agrega uno con el primer carácter cambiado. Revisados `apps/api/test/`, `tests/aislamiento/test/`, `holdout/` y `packages/db/test/`: el patrón no aparece en otro sitio (`alterar` cambia el último carácter; EO-5 filtra el carácter real; `toUpperCase`/`toLowerCase` sobre el token fallarían con probabilidad ≈ 1e-10, sin acción).
- Comando (Postgres propio, `COMPOSE_PROJECT_NAME=regalos-t14c-005`, puerto 55437, migraciones aplicadas, `down -v` al final): `pnpm vitest run --config vitest.pg.config.ts` en `packages/aplicacion`, 10 corridas seguidas.
- Salida: corridas 1 a 10: `Test Files 9 passed (9)`, `Tests 179 passed (179)`.
- `pnpm lint` y `pnpm typecheck` de la raíz: exit 0.

## T19 · Cobertura y mutantes de aplicación, API y db (tester, 2026-11-30)

Cuatro Postgres 18 propios (`COMPOSE_PROJECT_NAME=regalos-t19{a,b,c,d}-005`, puertos 55501, 55502, 55503 y 55511, `ENTORNO=prueba`, migraciones con el migrador, `down -v` al terminar): `a` para los mutantes de aplicación, `b` para los de API, `c` para los de db y `d` para las pruebas que escribía mientras corrían los mutantes (una primera corrida de aplicación en la base `a` se descartó porque yo la usé a la vez y la pisé). Stryker con `concurrency: 1` y `break: 80` de cada paquete; los tres corrieron en paralelo en una máquina de 4 vCPU, así que las duraciones incluyen contención (la de db, solo durante la primera hora).

### Resultado final

| Paquete | Cobertura por archivo (líneas · ramas) | Mutantes | Puntaje | Duración |
| --- | --- | --- | --- | --- |
| `@regalos/aplicacion` (297 pruebas, 548 mutantes) | antes: `ingresar` 88,9 · 92,6; `intentos` 100 · 66,7; `restablecer` 100 · 83,3; `sesiones` 93,3 · 70. Después: todos ≥ 100 · 93,3 | 530 muertos, 17 sobrevivientes, 1 sin cobertura (18 equivalentes) | **96,72 %** | 25 min 50 s (corrida completa final); la primera completa tardó 52 min 19 s |
| `@regalos/api` (387 pruebas, 401 mutantes) | antes: `acceso.controller` 100 · 70; `acceso.guard` 100 · 77,8; `filtro-errores` 83,9 · 50; `interceptor-orpc` 84,6 · 83,3; `limite-cuerpo` 95,2 · 78,6. Después: todos 100 · ≥ 92,9 (total 100 · 99,18) | 393 muertos, 1 timeout, 6 sobrevivientes, 1 sin cobertura (7 equivalentes) | **98,25 %** | 21 min 38 s (completa final); la primera completa, 40 min 2 s |
| `@regalos/db` (833 pruebas, 905 mutantes) | 100 · 95,83 en `envoltorios`, `contexto`, `tablas`, `conexion`; `acceso.ts` 100 · 100 (ver H-T19-3) | 733 muertos, 57 timeout, 106 sobrevivientes, 7 sin cobertura, 2 con error de ejecución | **87,49 %** | 155 min 10 s (completa inicial, 80,73 %) + 53 min 7 s (segunda pasada de `acceso`, `contexto`, `tablas` y `conexion` con `--force`; `envoltorios` se reutiliza) |

Puntajes por archivo (corrida final de cada paquete):

| Archivo | Puntaje | | Archivo | Puntaje |
| --- | --- | --- | --- | --- |
| `aplicacion/contrasenas.ts` | 98,28 | | `api/acceso.controller.ts` | 96,55 |
| `aplicacion/datos.ts` | 100 | | `api/acceso.guard.ts` | 100 |
| `aplicacion/ingresar.ts` | 97,70 | | `api/cookie.ts` | 100 |
| `aplicacion/intentos.ts` | 93,26 | | `api/filtro-errores.ts` | 98,85 |
| `aplicacion/politica-sesion.ts` | 100 | | `api/interceptor-orpc.ts` | 100 |
| `aplicacion/restablecer.ts` | 100 | | `api/limite-cuerpo.ts` | 95,00 |
| `aplicacion/sesiones.ts` | 100 | | `api/verificar-rutas.ts` | 97,83 |
| `aplicacion/tokens.ts` | 100 | | `db/acceso.ts` | 69,05 (26 equivalentes, ver abajo) |
| `aplicacion/usuarios.ts` | 95,83 | | `db/conexion.ts` | 100 |
| `aplicacion/validar-sesion.ts` | 93,75 | | `db/contexto.ts` | 84,54 |
| | | | `db/envoltorios.ts` | 89,81 |
| | | | `db/tablas.ts` | 88,24 |

Comandos (cada uno con `ENTORNO=prueba` y las cuatro `DATABASE_URL*` de su base): `pnpm --filter <paquete> run cobertura`; `pnpm --filter <paquete> exec stryker run` (API con `--tempDirName ../../.stryker-tmp`, ver H-T19-1; db y aplicación sin banderas; segunda pasada de db: `--mutate src/acceso.ts,src/contexto.ts,src/tablas.ts,src/conexion.ts --force --incremental`). Todas las corridas con `Final mutation score … ≥ break threshold 80` y salida 0. `pnpm lint` y `pnpm typecheck` de la raíz: salida 0.

### Pruebas nuevas

- `packages/aplicacion/test/acceso/`: `ip.pg.test.ts` (IPv6 por /64, IPv4 mapeada, claves de conteo), `ingresar-revalida.pg.test.ts` (ADV2-1: contraseña, baja o suspensión mientras corre argon2, con la fila bloqueada por una transacción abierta), `cobertura-t19.pg.test.ts` (hash ilegible, enlace de un usuario eliminado, `cambiarContrasena` frente a otro cambio, H-42, altas que fallan o no devuelven fila) y `mutantes-t19.pg.test.ts` (lista completa de contraseñas comunes, ventana de 15 min exactos, devolución del intento de la IP, logs de cada rechazo, el dueño no gestiona a quien no es su vendedor, `reactivar` frente a `suspender` y `eliminar`, tokens mal formados sin tocar la base con un disparador que falla si se toca); más `duranteCambio` y `esperarBloqueo` en `ayuda.ts`.
- `apps/api/test/`: `unidades-t19.pg.test.ts` (filtro de errores, interceptor, límite de cuerpo, cookie, verificación de rutas, `leerRutaMontada`) y `guard-controlador-t19.pg.test.ts` (guard y controlador con los casos de uso reemplazados).
- `packages/db/test/`: `acceso-esquema.pg.test.ts` (cada tabla, columna, clave, índice, CHECK y clave foránea de `src/acceso.ts` contra `0003_acceso.sql` y contra el catálogo de Postgres) y `mutantes-t19.pg.test.ts` (alcance y mensaje de los contextos del acceso; `comprobarConexion` pregunta `select 1`).

### Mutantes equivalentes o sin camino observable (una línea cada uno)

Aplicación (18):
- `contrasenas.ts` L58 (`'contrasena-ficticia-que-nadie-usa'` → `""`): el hash ficticio solo da el costo; su resultado se descarta y `verificarContrasena(null, …)` devuelve `false` siempre.
- `ingresar.ts` L72 (`usuario === undefined` → `false`): sin usuario `correcta` es `false`, así que `!correcta` lanza el mismo error y escribe el mismo log.
- `ingresar.ts` L79 (`usuario.estado !== 'activo'` → `false`): la revalidación `FOR SHARE` del paso 3 lanza el mismo `ACCESO_SUSPENDIDO` y el mismo log antes de crear la sesión.
- `intentos.ts` L23 (`?? ip` → `&& ip`): `split('%')[0]` nunca es `undefined`; con `&&` la zona queda pegada al último grupo, que `slice(0, 4)` descarta.
- `intentos.ts` L38 (2, `!ip.includes(':')` → `false` y `':'` → `""`): atajo; sin «:» `gruposIpv6` da `null` (un grupo, no ocho) y `identificarIp` devuelve `ip` igual.
- `intentos.ts` L73 (2, `!fila` → `false` y `true` → `false`): el `INSERT … ON CONFLICT DO UPDATE … RETURNING` siempre devuelve la fila; la rama no se alcanza.
- `intentos.ts` L75 (`bloqueo_ms !== null` → `true`): `Number(null)` es 0 y `ahoraMs < 0` es falso: mismo resultado.
- `usuarios.ts` L141 (`objetivo.estado === 'activo'` → `true`): quien actúa es otro administrador activo, así que `exigirOtroAdministrador` pasa igual con un objetivo suspendido.
- `usuarios.ts` L66 (4: `i < 6` → `true`, `i <= 6`, `i++` → `i--`, `actual !== null` → `true`): cota de profundidad contra cadenas cíclicas de `cause` y guarda de `null`; ningún error de Drizzle o de pg las produce (la cadena real tiene dos niveles y termina en `undefined`, caso que sí se prueba).
- `usuarios.ts` L68 (3: `&&` → `||`, `code === '23505'` → `true`, `typeof constraint === 'string'` → `true`): otro error con `constraint` (p. ej. un CHECK) devolvería un nombre que no es ninguno de los dos índices, y todo cae en el `throw error` final.
- `validar-sesion.ts` L18 (`token === undefined` → `false`): `tieneFormaDeToken(undefined)` prueba la cadena «undefined» y da `false`: mismo `NO_AUTENTICADO` sin consulta.

API (7):
- `acceso.controller.ts` L82 (`{ status: 400 }` → `{}`): oRPC da 400 a `BAD_REQUEST` por defecto.
- `acceso.controller.ts` L55 (`req?.res` → `req.res`): `actorDe(req)` ya lanzó si no hay petición.
- `filtro-errores.ts` L28 (`estado >= 400` → `> 400`): con estado 400 sale 400 de las dos formas.
- `limite-cuerpo.ts` L19 (3): `split(';')[0]` nunca es `undefined`; un tipo ausente o reemplazado por texto cualquiera sigue sin ser JSON (415 igual); el `?? ''` final es inalcanzable.
- `verificar-rutas.ts` L17 (`descriptor?.value` → `descriptor.value`): los nombres salen de `getOwnPropertyNames`, el descriptor siempre existe.

db (`acceso.ts` 26, `contexto.ts` 15, `tablas.ts` 2):
- `acceso.ts` (26, el nombre de cada columna `'id'`, `'rol'`, … → `""`): Drizzle usa la clave de la propiedad cuando el nombre queda vacío (`setName`), y en estas tablas clave y nombre son el mismo; el efecto lo vigila `acceso-esquema.pg.test.ts` contra la migración, y por eso el resto de `acceso.ts` (tipos, defaults, CHECK, índices, claves foráneas) murió.
- `contexto.ts` L72, L78 y L84 (12, la guarda `typeof ctx !== 'object' || ctx === null`): `WeakSet.prototype.has` devuelve `false` para `null` y primitivos, así que `!deAcceso.has(ctx)` ya rechaza lo mismo con el mismo error.
- `contexto.ts` L16 (2, sin `^` o sin `$`) y L27 (`x.length <= largoMaximo` → `true`): el largo y la expresión anclada se tapan entre sí; quitar una sola defensa no deja pasar nada.
- `tablas.ts` L16 (`'tienda_id'` → `""`): igual que `acceso.ts`, el nombre vacío cae a la clave `tienda_id`.
- `tablas.ts` L21 (`[]` → `["Stryker was here"]`): `pgTable` ignora los elementos del arreglo extra que no son índices ni restricciones.
- `envoltorios.ts` (63 sobrevivientes y 7 sin cobertura, 89,81 %): son las mismas familias que ya justificó 004 (T17d, `docs/specs/004-*/resultados.md`): `saltarBlancos`, `finDeCadena`, `leerEntreComillas` y `fichar` del analizador de la guarda (una vuelta de más del bucle, `<` por `<=`, cadenas de reemplazo que nadie compara, el cuerpo entre `$$` que se analiza igual), `permite`/`query` (resultado del `rollback` fallido, estado `iniciar`, `default`) y las ramas de `comprobarSesion` que la guarda ya no deja alcanzar (defensa en profundidad conservada por T19a/T19b). No se tocó ninguna; no hay mutante nuevo de 005 en el archivo (`enAcceso` solo suma la línea 460, el `?? ''` de `tiendaId`, sin camino: `alcanceDe` devuelve siempre la tienda en alcance de tienda).

### Hallazgos para la orquestación (no toqué producción ni configuración)

- **H-T19-1 · `apps/api/stryker.config.mjs` no corre tal cual.** La prueba de arranque de Stryker falla (`Cannot find module '../../../packages/db/test/arnes/index.js'`): `apps/api/test/apoyo.ts` importa el arnés de 004 por ruta relativa y el sandbox por defecto (`apps/api/.stryker-tmp/sandbox-*`) cambia la profundidad. Con `--tempDirName ../../.stryker-tmp` (el sandbox queda a la misma profundidad) corre. `scripts/ci-mutantes.sh` ejecuta `pnpm run mutantes` sin banderas, así que el job `mutantes` de CI 2 fallaría en la API: T20 debe poner `tempDirName: '../../.stryker-tmp'` en esa configuración (o importar el arnés por paquete). El `.stryker-tmp` de la raíz ya está ignorado por git y por ESLint (`**/.stryker-tmp/`).
- **H-T19-2 · Bloqueo mortal (40P01) intermitente → 500 en bajas simultáneas de administradores.** `ronda2.adv2.pg.test.ts` › «ADV2-11» falló sola en la prueba de arranque de una corrida de Stryker, en 1 de 6 corridas seguidas (base `d`) y en 1 de 9 (base `b`), y una prueba de diagnóstico de hasta 60 rondas (borrada después) capturó el error en 2 de 3 corridas: `Failed query: SELECT id FROM usuarios WHERE rol = 'administrador' AND estado = 'activo' ORDER BY id FOR UPDATE` → `deadlock detected` (`exigirOtroAdministrador` en `packages/aplicacion/src/acceso/usuarios.ts`) → la API responde 500. La spec dice «nunca 500» en ese escenario. Hay que corregir producción (p. ej. tomar los candados en un orden único antes de actualizar el objetivo, o reintentar ante `40P01`); hasta entonces la prueba es inestable y puede tumbar el arranque de Stryker en CI (me pasó una vez en la API).
- **H-T19-3 · `packages/db/vitest.pg.config.ts` no mide `src/acceso.ts`.** Su `coverage.include` lista `envoltorios`, `contexto`, `tablas` y `conexion`, no `acceso`; la spec pide cobertura ≥ 90 % por archivo sobre `acceso.ts`. Medido a mano (`--coverage.include=src/acceso.ts`): 100 % líneas, funciones y sentencias. Falta agregarlo a la configuración.
- **H-T19-4 · El 89,09 % de db que citó el informe de T19b no se reproduce.** Medido: 80,73 % en la corrida completa (casi en el umbral) porque `acceso.ts` entró con 0 % (86 mutantes, ninguna prueba miraba el esquema de Drizzle); con `acceso-esquema.pg.test.ts` quedó en 87,49 %.
- **H-T19-5 · `timeout-minutes: 150` del job `mutantes` no alcanza.** Medido con contención: db 155 min (más 53 min de la pasada parcial, que no cuenta en CI), aplicación 26 min, API 22 min: suma de 203 min en una máquina de 4 vCPU compartida entre las tres corridas (no medí cada una sola), y T20 pide ≥ 1,5 × la medida (≈ 305 min, bajo las 6 h de GitHub). Conviene un job por paquete o `ignoreStatic` (106 de los 905 mutantes de db son estáticos y se estiman en el 84 % del tiempo de db).
- **H-T19-6 · Stryker `--incremental` reutiliza los mutantes estáticos** (constantes y definiciones de módulo, como la lista de contraseñas comunes o `acceso.ts`) aunque se agreguen pruebas, porque no tienen pruebas que los cubran una por una; para volver a medirlos hace falta `--force` o una corrida completa. Lo apliqué así; vale una línea en la plantilla de verificación.
- **Pendiente de la orquestación:** las carpetas `.stryker-tmp` (en `packages/aplicacion`, `packages/db` y la raíz, por H-T19-1) siguen en disco; el hook del rol tester no deja borrarlas. Están ignoradas por git y por ESLint.

## T21 · Verificación final (tester, 2026-11-30 a 2026-12-01)

Rama `claude/cool-einstein-1mqglr` en el commit `a6da798`, sin cambios sin comprometer. Postgres 18 propio (`COMPOSE_PROJECT_NAME=regalos-t21-005`, `POSTGRES_PUERTO=55521`, `ENTORNO=prueba`, migraciones con el migrador), levantado con `docker compose -f infra/compose.dev.yml up -d --wait postgres`; para la E2E, además `up -d --build migrador api panel` (imágenes reales del `Dockerfile`). Apagado al final con `docker compose -f infra/compose.dev.yml down -v --rmi local`. Las cuatro `DATABASE_URL*` apuntan a `localhost:55521/regalos` con las claves de desarrollo (`regalos_app`, `regalos_cola`, `regalos_migrador`, `regalos`) y `PANEL_URL=http://localhost:3001`. Sin builds en paralelo.

### Resumen

| Comprobación | Comando | Resultado |
| --- | --- | --- |
| Ocultos EO-1 a EO-6, primera corrida | `HOLDOUT_SIN_COMPILAR=1 pnpm --filter @regalos/api exec vitest run --config ../../docs/specs/005-acceso-y-sesiones/holdout/vitest.config.ts` (tras `pnpm build`) | **63 de 65**; 4 archivos en verde (EO-1, EO-2, EO-4, EO-6) y 2 pruebas rojas, una en EO-3 y otra en EO-5. **No es sobreajuste**: las dos son defectos de los propios ocultos (ver abajo). 32 s, salida 1 |
| Ocultos, segunda corrida (ya en regresión, con las dos correcciones) | `pnpm --filter @regalos/tests-aislamiento test:pg` (Postgres propio, `apps/api` recompilada) | `Test Files  21 passed (21)`, `Tests  371 passed (371)` = 306 de antes + **65 de 65 ocultos**, salida 0, 44 s |
| `test:pg` de todo el monorepo | `pnpm test:pg` (turbo, `--concurrency=1`) | `Tasks: 11 successful, 11 total`, salida 0, 2 min 53 s. db 22 archivos / 839 pruebas; aplicación 13 / 297; API 12 / 387; `tests/aislamiento` 15 / 306; todas en verde |
| Pruebas sin base | `pnpm exec turbo run test --force` (sin `DATABASE_URL*`) | `Tasks: 21 successful, 21 total`, salida 0, 27 s (contracts 91, config 1382, aislamiento 21, db 28 + 3 omitidas, api 9, worker 5, panel 2, marketplace 2) |
| E2E de la cookie en Chromium | `PLAYWRIGHT_BROWSERS_PATH=<scratchpad>/pw pnpm --filter @regalos/tests-e2e test:e2e` con la pila de `docker compose` (panel :3001, API :3000) | `5 passed (2.1s)`, salida 0 |
| Lint | `pnpm lint` | salida 0 |
| Tipos | `pnpm exec turbo run typecheck --force` | `Tasks: 18 successful, 18 total`, 0 en caché, salida 0 |
| Mutantes de `usuarios.ts` (T19c) | `pnpm exec stryker run --mutate src/acceso/usuarios.ts --force` en `packages/aplicacion` | **95,88 %** (186 muertos, 8 sobrevivientes, 0 sin cobertura), `Final mutation score of 95.88 is greater than or equal to break threshold 80`, salida 0, 4 min 57 s |

La cobertura y el resto de los mutantes siguen con T19: desde T19 (`8391c52`) el único cambio de código de producción es T19c en `packages/aplicacion/src/acceso/usuarios.ts` (`git log 8391c52..HEAD -- packages/{db,aplicacion,contracts}/src apps/api/src` trae solo `5c2e633`); db y API cambiaron únicamente su configuración (T20b, `07d1476`).

### Ocultos: dos defectos de los propios escenarios (hallazgo H-T21-1, corregido)

La primera corrida contra el código actual dio 63 de 65. Con las pruebas visibles en verde, las dos rojas no vienen del código: el código hace lo que la spec manda.

- **EO-3, «Carla contra Beto, Ana, un eliminado, un administrador y un inexistente»** (`EO-3-otra-tienda-por-http.test.ts:51`): espera `SELECT count(*) FROM public.enlaces_acceso` = 0, pero antes, en el mismo escenario, Ana da de alta a Gael con `usuarios.crear` y por CA-13 esa alta deja su enlace de activación (1 fila). Recibido `[{ n: 1 }]`. La intención («ningún ataque genera enlaces») se conserva comparando con el conteo tomado antes del recorrido. Las aserciones que siguen (líneas 52 y 53: las sesiones de Ana y Dante siguen sirviendo) no llegaron a correr.
- **EO-5, «restablecer exige el Origin del panel y una contraseña que cumpla…»** (`EO-5-tokens-y-enlaces.test.ts:287`): comprueba que el cuerpo del 400 no repite la contraseña débil enviada (`not.toContain(debil)`), pero una de las débiles es la palabra `contraseña` y el mensaje fijo de `CONTRASENA_DEBIL` dice «La contraseña debe tener al menos 8 caracteres…». Falso positivo del eco. Una forma que conserva la intención: comparar que el cuerpo del 400 es idéntico para las cuatro débiles. Las aserciones que siguen (ninguna débil se guardó; un enlace no reactiva a un suspendido) no llegaron a correr.
- **Corregidos con autorización de la orquestación** (como en 004, T18), sin cambiar la intención: EO-3 compara el conteo de `enlaces_acceso` con el tomado antes del recorrido (`enlacesAntes`) en vez de con 0; EO-5 comprueba que el cuerpo del 400 sea idéntico para las cuatro contraseñas débiles (un eco lo cambiaría) en vez de `not.toContain`. Motivo: defecto del escenario, no del código. En la segunda corrida las aserciones posteriores de las dos pruebas (EO-3: las sesiones de Ana y Dante siguen sirviendo; EO-5: ninguna débil se guardó y un enlace no reactiva a un suspendido) corrieron y pasan contra el código sin cambios.
- **Pasados a regresión** con `git mv` a `tests/aislamiento/test/regresion-005/eo-N-….pg.test.ts` (más `comun.ts`; `holdout/` conserva los `.md` y su README apunta a la nueva ruta; se retiraron `vitest.config.ts` y `preparar.mjs`). `tests/aislamiento/vitest.config.ts` ahora lleva `testTimeout: 180_000` y `hookTimeout: 300_000` (un archivo tarda hasta 8 s con argon2 real). Con `pnpm test` (sin base) los 65 se excluyen por `*.pg.test.ts`: 21 de 21. `pnpm lint` salida 0; `pnpm exec turbo run typecheck --force` 18 de 18; `tsc --noEmit` ad hoc sobre `regresion-005/` sin errores.
- Además, lo que esas dos pruebas defendían lo cubren las visibles: CA-16 por HTTP (`tests/aislamiento/test/http-co09.pg.test.ts`: «la foto de las cuentas sigue igual», sin enlaces nuevos) y la entrada hostil sin eco (`apps/api/test/entrada-400.pg.test.ts`, «cambiarContrasena y restablecer»).

### Criterios de aceptación con evidencia

Todas las pruebas citadas están en verde en la corrida de `test:pg` de arriba (salvo indicación). `aplic.` = `packages/aplicacion/test/acceso/`; `api` = `apps/api/test/`; `aisl.` = `tests/aislamiento/test/`; `db` = `packages/db/test/`; `contr.` = `packages/contracts/test/acceso.test.ts`.

| CA | Evidencia |
| --- | --- |
| CA-1 | `aplic./ingresar.pg.test.ts` («CA-1 · ingreso correcto»: tres formatos del celular, dos tokens distintos que sirven); `api/ingreso-cookie.pg.test.ts` («CA-1: ingresar»: 200, cookie `__Host-sesion` con `HttpOnly; Secure; SameSite=Lax; Path=/` sin `Domain`, token ausente del cuerpo y de otros encabezados); `contr.` («Celular y normalizarCelular»); E2E de Chromium: el navegador acepta la cookie en `http://localhost` (prueba 1 de 5); ocultos EO-4 (variantes del celular) |
| CA-2 | `aplic./ingresar.pg.test.ts` («CA-2 · sin enumeración»: mismo cuerpo, sin cookie), `aplic./contrasenas.pg.test.ts` («sin hash cuesta lo mismo que con hash», mediana ≥ 50 %), `aplic./enlaces.pg.test.ts` (sin contraseña hasta usar el enlace); ocultos EO-4 (tiempos y cuerpos) |
| CA-3 | `aplic./ingresar.pg.test.ts` («CA-3 · suspendidos»: Beto suspendido y T1 suspendida, con la correcta → `ACCESO_SUSPENDIDO` sin cookie; con la errada, la de CA-2) |
| CA-4 | `aplic./ingresar.pg.test.ts` («CA-4 · solo el SHA-256 del token en la base»), `api/ingreso-cookie.pg.test.ts` («CA-4: la base solo guarda el SHA-256»; el valor guardado como cookie → 401), `db/acceso-politicas.pg.test.ts` («CA-4 a nivel de base: el token no se guarda»); E2E (prueba 5: en la base solo el hash del token del navegador); EO-5 (el hash usado como token) |
| CA-5 | `aplic./sesiones.pg.test.ts` («validarSesion (CA-5)»: sin cookie, carácter cambiado, otro formato, tras `salir`; mismo cuerpo), `api/ingreso-cookie.pg.test.ts` («CA-5: sesion»: borra la cookie); EO-5 |
| CA-6 | `aplic./sesiones.pg.test.ts` («CA-6 · la sesión cae en la petición siguiente, por cada vía»), `api/sesion-vias.pg.test.ts` («CA-6 · la sesión cae en la petición siguiente»: las seis vías (a) a (f) por HTTP, `sesion` y `usuarios.listar`; filas de `sesiones` borradas en (a), (b), (d), (e)), `aisl./co-09.pg.test.ts` («CA-6 · enPublico»); `api/ronda2.adv2.pg.test.ts`; ocultos EO-1 (todas las vías por cualquier ruta) |
| CA-7 | `aplic./sesiones.pg.test.ts` («CA-7 · vigencia por rol (PA-2)») y `aplic./politica-sesion.pg.test.ts`; `api/sesion-vigencia.pg.test.ts` («CA-7 · vigencia de la sesión»: inactividad e ingreso + 90 días, con el `Reloj` simulado, a 1 s del límite); EO-1 |
| CA-8 | `aplic./sesiones.pg.test.ts` («CA-8 · salir y cerrar las otras sesiones»), `api/ingreso-cookie.pg.test.ts` («CA-8: salir y cerrarOtrasSesiones»); EO-1 |
| CA-9 | `api/origen.pg.test.ts` («CA-9 · Origin»: `https://ataque.example` y sin `Origin` → 403 `PROHIBIDO` sin cambios; `GET` sin `Origin` funciona); E2E (prueba 4: POST desde otro origen → 403 y sin cookie); EO-2, EO-5 (restablecer también exige el `Origin`) |
| CA-10 | `aplic./contrasenas.pg.test.ts` (`hashearContrasena`: `$argon2id$`, m ≥ 19456, t ≥ 2, p = 1, hashes distintos con la misma contraseña; `exigirContrasenaFuerte`: 7 caracteres, comunes, 8 con espacios y `ñ`), `contr.` («Contrasena (PA-1, CA-10)» y «entradas de las rutas (CA-10 largo, CA-15)»: 129 caracteres → 400), `api/entrada-400.pg.test.ts` (400 sin eco, también en `ingresar`); EO-5 |
| CA-11 | `aplic./sesiones.pg.test.ts` («CA-11 · cambiarContrasena»: actual errada → 401, correcta → cierra las demás y conserva la actual), `aplic./intentos.pg.test.ts` («cambiarContrasena cuenta como intento (CA-11)»); EO-1 (la otra sesión cae) |
| CA-12 | `aplic./intentos.pg.test.ts` («por celular»: 5 fallos, 6.º → 429 aun con la correcta, formato `+51 987 654 321`, 15 min exactos, reinicio con ingreso correcto, celular inexistente igual; «por IP»: 30 fallos; «el intento se reserva antes de argon2»), `aplic./ip.pg.test.ts`, `api/intentos-ip.pg.test.ts` («CA-12 · intentos por IP y reinicio»: `X-Forwarded-For` ignorado sin proxy confiable, conteo que sobrevive a reiniciar la app); EO-4 |
| CA-13 | EO-5 `regresion-005/eo-5-tokens-y-enlaces.pg.test.ts` (12 pruebas, todas en verde tras la corrección de H-T21-1; «restablecer exige el Origin del panel y una contraseña que cumpla…»), `aplic./enlaces.pg.test.ts` («alta y activación», «lo que no vale es ENLACE_INVALIDO, idéntico»: segundo uso, 24 h + 1 s, alterado, enlace anterior a uno nuevo; «simultáneos»: exactamente uno), `aplic./tokens.pg.test.ts`, `db/acceso-tablas.pg.test.ts` («enlace de un solo uso (DELETE … RETURNING): cinco usos a la vez, una sola recibe la fila») |
| CA-14 | `aplic./usuarios.pg.test.ts` («CA-14 · cupo de rol (RF-002)»: cupo lleno, suspendido ocupa, eliminado libera, altas simultáneas, `CELULAR_EN_USO` sin nombrar), `db/acceso-tablas.pg.test.ts` («altas simultáneas por enAcceso»: el cupo y el índice de celular los garantiza la base); EO-6 |
| CA-15 | `contr.` («matriz de roles por ruta (CA-15, PA-4)»), `api/matriz-roles.pg.test.ts` («CA-15 · matriz rol × ruta», «el dueño solo administra a su vendedor», «el administrador crea y administra a todos», «nadie se suspende ni se elimina a sí mismo; el último administrador no cae»), `aplic./usuarios.pg.test.ts` («CA-15 · permisos por rol»); EO-2 (escalada) y EO-6 (último administrador) |
| CA-16 | `aisl./http-co09.pg.test.ts` (las seis rutas con `{id}` contra un inexistente, `listar` solo de T2, `tiendaId` en la entrada), `aplic./usuarios.pg.test.ts` («CA-16 · una tienda no toca a la otra»), `db/acceso-politicas.pg.test.ts` («CA-16 a nivel de base»); `regresion-005/eo-3-otra-tienda-por-http.pg.test.ts` (5 pruebas en verde: Carla contra Beto, Ana, un eliminado, un administrador y un inexistente, 404 y cuerpo idénticos y sin enlaces nuevos; «el mismo rastro al revés») |
| CA-17 | `api/rutas-montadas.pg.test.ts` («CA-17 · el contrato declara el acceso de cada ruta»), `api/unidades-t19.pg.test.ts` («leerRutaMontada y verificarAccesoDeLasRutas (CA-17)»: sin declaración falla con su nombre), `contr.` («inventario de rutas (CA-17)»), `aisl./http-co09.pg.test.ts` («recorrido de todas las rutas del contrato (CA-17, build y arranque)»: toda ruta no pública sin sesión → 401 con el mismo cuerpo; públicas `salud`, `ingresar`, `restablecer`) |
| CA-18 | `aisl./catalogo.pg.test.ts` («CA-18: %s existe con RLS habilitada y forzada y no está entre las globales sin RLS», una por tabla), `db/acceso-tablas.pg.test.ts` («CHECK que ata el rol con la tienda (CA-18)»: `23514`), `db/acceso-permisos.pg.test.ts` («app_tienda, app_plataforma y app_publico (CA-18)»: hash → `42501`, `app_publico` no lee nada), `db/acceso-politicas.pg.test.ts` («lectura de `usuarios` por los demás roles (CA-18)») |
| CA-19 | `aplic./logs.pg.test.ts` («logs del acceso (CA-19)»: ingreso, fallo, bloqueo, restablecimiento y alta sin celular, contraseña, token, enlace, hash, nombre ni IP), `api/entrada-400.pg.test.ts` (el 400 de `ingresar` y `usuarios.crear` no repite celular ni contraseña), `api/unidades-t19.pg.test.ts` (filtro de errores) |
| CA-20 | Job `mutantes` de CI 2 por paquete (T20). En verde con los umbrales reales y en rojo con `--umbral 99`, que muestra el puntaje: ver «Logs de T20» abajo. Mutantes de T19 y T21: ver el cuadro de puntajes |

Ningún CA queda sin evidencia. Sin dudas: CA-16 por HTTP (EO-3) y `restablecer` de CA-10 y CA-13 (EO-5) tienen evidencia propia en la segunda corrida de los ocultos (H-T21-1 corregido).

### Lista de verificación de sesiones (ASVS 4.0.3)

| Punto | CA | Evidencia |
| --- | --- | --- |
| V2.1.1, V2.1.2, V2.1.7 (mínimo 8, máximo 128, lista de comunes) | CA-10 | `aplic./contrasenas.pg.test.ts`, `contr.` («Contrasena (PA-1, CA-10)»), `api/entrada-400.pg.test.ts` |
| V2.2.1 (anti-automatización) | CA-12 | `aplic./intentos.pg.test.ts`, `api/intentos-ip.pg.test.ts`, EO-4 |
| V2.3.1, V2.5.6 (enlace aleatorio, de un solo uso, que vence) | CA-13 | `aplic./enlaces.pg.test.ts`, `aplic./tokens.pg.test.ts`, `db/acceso-tablas.pg.test.ts`, EO-5 |
| V2.5.4 (sin cuentas compartidas ni por defecto) | n/a | Ninguna migración inserta usuarios: `grep -il "insert into.*usuarios" packages/db/migraciones/*.sql` sin resultados (salida 1); `hash_contrasena` no tiene valor por defecto y una cuenta nueva no tiene contraseña hasta usar el enlace (CA-13, `aplic./enlaces.pg.test.ts`). Las pruebas siembran usuarios inventados por SQL como admin |
| V3.2.1 a V3.2.3 (token nuevo en cada ingreso, aleatorio, solo su hash en la base) | CA-1, CA-4 | `aplic./ingresar.pg.test.ts` (dos tokens distintos), `aplic./tokens.pg.test.ts`, `api/ingreso-cookie.pg.test.ts`, `db/acceso-politicas.pg.test.ts` |
| V3.3.1 a V3.3.3 (cierre de sesión, vencimiento, cierre de las otras al cambiar la contraseña) | CA-7, CA-8, CA-11 | `aplic./sesiones.pg.test.ts`, `api/sesion-vigencia.pg.test.ts`, `api/sesion-vias.pg.test.ts` |
| V3.4.1 a V3.4.4 (`Secure`, `HttpOnly`, `SameSite`, prefijo `__Host-`) | CA-1 | `api/ingreso-cookie.pg.test.ts`; E2E de Chromium (la cookie con sus cuatro atributos y sin `Domain` en el navegador real) |
| V4.2.2 (anti-CSRF) | CA-9 | `api/origen.pg.test.ts`, E2E (prueba 4) |
| V4.1.1 a V4.1.3, V4.2.1 (control de acceso en el servidor, mínimo privilegio, sin acceso a datos ajenos) | CA-15 a CA-17 | `api/matriz-roles.pg.test.ts`, `api/rutas-montadas.pg.test.ts`, `aisl./http-co09.pg.test.ts`, EO-2 y EO-3 |

### Mutantes de `usuarios.ts` tras T19c y T20b (paso 3)

`pnpm exec stryker run --mutate src/acceso/usuarios.ts --force` en `packages/aplicacion`, con la base de arriba: 194 mutantes, 186 muertos, 8 sobrevivientes, 0 sin cobertura, **95,88 %** (≥ 80 %), salida 0, 4 min 57 s. Es el mismo puntaje que dio el job completo de aplicación en T20 (96,73 % del paquete, `usuarios.ts` 95,88). Los 8 sobrevivientes son los equivalentes de T19: L66 (4: cota y guarda de la cadena de `cause`), L68 (3: `&&`, `code === '23505'`, `typeof constraint`) y L159 (`objetivo.estado === 'activo'` → `true`, antes L141, con la numeración que dejó T19c; sigue siendo equivalente porque quien actúa es otro administrador activo, así que `exigirOtroAdministrador` pasa igual). Aplicación como paquete: 96,73 % (T20); API 98,25 % y db 87,49 % (T19, sin cambios en su código); cobertura por archivo ≥ 90 % en los tres (T19, db con `acceso.ts` en la configuración desde T20b).

### H-T19-2 · corregido por T19c

El bloqueo mortal `40P01` en bajas simultáneas de administradores (`exigirOtroAdministrador`) quedó corregido por T19c (`5c2e633`): toda baja o reactivación toma primero, en una sola sentencia y por `id`, al objetivo y a los administradores no eliminados. Evidencia de T19c: ADV2-11 repetida 40 veces seguidas, 40 de 40 en verde (`Tests  1 passed | 14 skipped`, sin un solo 500). Evidencia de T21: `apps/api/test/ronda2.adv2.pg.test.ts` (ADV2-11) dentro de la corrida completa de la API (387 de 387, salida 0) y el oculto EO-6 «dos administradores que se suspenden entre sí a la vez: nunca quedan los dos suspendidos», en verde. La cobertura y los mutantes de `usuarios.ts` (arriba) se midieron con el código de T19c.

### Logs de T4 (CI 2 con los paquetes nuevos, devops, 2026-11-30)

Réplica local de los jobs de `ci-completo.yml` en un clon limpio, con `CI=true`, Postgres propio y los mismos comandos (script del devops, `scratchpad/t4/job.sh`); las pruebas aún estaban en rojo por diseño (T4 pide ver que corran y fallen por las pruebas, no por el job). Logs completos: `scratchpad/t4/log-aislamiento.txt`, `log-mutantes.txt`, `lint.txt`, `typecheck.txt`.

| Job | Paso | Comando | Salida | Duración |
| --- | --- | --- | --- | --- |
| `aislamiento-e2e` | Instalar | `pnpm install --frozen-lockfile` | 0 | 1 s |
| | Compilar | `pnpm --filter @regalos/db... --filter @regalos/aplicacion... --filter @regalos/api... --filter @regalos/tests-aislamiento... build` | 0 | 9 s |
| | Usuarios y migraciones | `infra/postgres/usuarios.sh` y `pnpm --filter @regalos/db run migrar` → `migraciones.aplicadas` | 0 | 3 s |
| | Pruebas sin base | `pnpm --filter @regalos/tests-aislamiento --filter @regalos/tests-e2e run test` | 1: `exportaciones.test.ts`, «exporta exactamente el contrato» (faltaban `enAcceso`, `crearContextoAccesoGlobal`, `contextoAccesoDeTienda` en la lista; la ajustó T5) | 2 s |
| | `test:pg` | `pnpm --workspace-concurrency=1 --filter @regalos/db --filter @regalos/aplicacion --filter @regalos/api --filter @regalos/tests-aislamiento run test:pg` | 1: db `15 passed (15)`, `570 passed (570)`; aplicación y API «No test files found» (aún sin pruebas, salida 0); aislamiento `Test Files  1 failed \| 13 passed (14)`, `Tests  1 failed \| 193 passed (194)` (la misma prueba de exportaciones) | 46 s |
| `mutantes` | Instalar, compilar, migrar | igual, con `@regalos/config...` | 0, 0, 0 | 1 s, 7 s, 2 s |
| | Cobertura y mutantes | `scripts/ci-mutantes.sh ""` | 1: `@regalos/api` sin pruebas, cobertura 0 % de `acceso.controller.ts` y `acceso.guard.ts` (`ERROR: Coverage for lines (0%) does not meet global threshold (90%)`) | 1 s |
| Local | Lint | `pnpm lint` | 0 | 2,6 s |
| Local | Tipos | `pnpm typecheck` | 0 | 14,4 s |

El job sí corría los paquetes nuevos y fallaba por falta de código y de pruebas, no por el job. Hoy (T21) esos mismos pasos dan salida 0: `test:pg` (arriba) y, para `mutantes`, la medida de T20 (abajo).

### Logs de T20 (un job de mutantes por paquete y CA-20, devops, 2026-11-30)

Corrida local de `scripts/ci-mutantes.sh` en un clon (`scratchpad/clon-t20`), `CI=true`, Postgres 18 propio, aplicación como paquete. Logs completos (71 KB cada uno): `scratchpad/verde-aplicacion.log` y `scratchpad/rojo-aplicacion.log`.

- **Verde con los umbrales reales**: `scripts/ci-mutantes.sh "" --paquete packages/aplicacion`. Cobertura: `Test Files  13 passed (13)`, `Tests  297 passed (297)`, líneas 100 %, ramas 98,72 %. Mutantes: 532 muertos, 17 sobrevivientes, 1 sin cobertura, `Final mutation score of 96.73 is greater than or equal to break threshold 80`, `Mutantes comprobados en 1 paquete(s) de 1 con configuración.`, **`CODIGO_SALIDA=0`, `DURACION_SEG=1418`** (23 min 38 s; Stryker `Done in 22 minutes and 46 seconds`).
- **Rojo con el umbral subido (CA-20)**: `scripts/ci-mutantes.sh "" --paquete packages/aplicacion --umbral 99`. Mismo puntaje en la tabla y luego `ERROR MutationTestReportHelper Final mutation score 96.73 under breaking threshold 99, setting exit code to 1 (failure).` y `ERR_PNPM_RECURSIVE_EXEC_FIRST_FAIL … stryker run stryker.umbral-tmp.config.mjs`; **`CODIGO_SALIDA=1`, `DURACION_SEG=1376`** (22 min 56 s; `Done in 22 minutes and 9 seconds`). El script muestra el puntaje y sale en rojo: CA-20 comprobado una vez.
- **Prueba de arranque (dry-run) de API y db** con la configuración de T20b (`tempDirName: '../../.stryker-tmp'` en la API; H-T19-1): `scratchpad/dryrun-api.log` → `Found 8 of 79 file(s) to be mutated`, 401 mutantes, `Initial test run succeeded. Ran 387 tests in 52 seconds`, `API_CODIGO=0 SEG=54`; `scratchpad/dryrun-db.log` → 5 archivos, 905 mutantes, `Initial test run succeeded. Ran 833 tests in 56 seconds`, `DB_CODIGO=0 SEG=59`. La medida completa de cada paquete es la de T19 (aplicación 26 min, API 22 min, db 155 min con contención); los `timeout-minutes` de cada job salen de ellas × ≥ 1,5 (commit `48ae308`).

## T22 · Revisión final (arquitecto, 2026-12-01)

Cambios pedidos: ver `revision.md` (veredicto, los seis supuestos que la spec no fijaba, desvíos aceptados y H-51 a H-53). Tareas nuevas T22a a T22d en `tasks.md`; T23 espera a T22d. Sin preguntas de negocio.

## T22e · Control de `mutantes-t19` ajustado al nuevo `restablecer` (tester, 2026-12-01)

Comandos (Postgres propio, `COMPOSE_PROJECT_NAME=regalos-t22e-005`, `POSTGRES_PUERTO=55522`, `ENTORNO=prueba`, migraciones con el migrador, `DATABASE_URL*` a `localhost:55522/regalos`; `docker compose -f infra/compose.dev.yml down -v` al terminar).

- **Cambio**: un disparador no se dispara con un `SELECT`, y desde T22b `restablecer` solo lee `enlaces_acceso` antes de bloquear al usuario. El disparador `BEFORE DELETE` se reemplazó por `sinTablaDeEnlaces`, que renombra la tabla mientras corre la prueba y la devuelve en `finally`: cualquier consulta que la nombre falla con `relation "enlaces_acceso" does not exist`. Los 8 casos de token mal formado exigen `ENLACE_INVALIDO` con la tabla ausente (si la guarda se quitara, el `SELECT` fallaría con otro error); el control exige que un token bien formado sí falle por esa ausencia. Archivo: `packages/aplicacion/test/acceso/mutantes-t19.pg.test.ts`.
- `pnpm --filter @regalos/aplicacion test:pg` (dos corridas): `Test Files  14 passed (14)`, `Tests  300 passed (300)`.
- `pnpm exec stryker run --mutate src/acceso/restablecer.ts --force` en `packages/aplicacion`: **100 %** (26 muertos, 0 sobrevivientes, 0 sin cobertura), `Final mutation score of 100.00 is greater than or equal to break threshold 80`, 5 min 18 s. Cobertura de `restablecer.ts` con la suite pg: líneas 100 %, ramas 100 % (8/8).
- `pnpm --filter @regalos/aplicacion typecheck` y `eslint` del archivo: salida 0.

Puntajes finales de los 4 archivos de T22b: `datos.ts` **100 %**, `sesiones.ts` **100 %**, `usuarios.ts` **95,88 %**, `restablecer.ts` **100 %**.

H-51 (interbloqueos de `restablecer` y `generarEnlace`): **corregido por T22b (código) y T22e (prueba de mutantes)**; falta solo la revisión de T22d.
