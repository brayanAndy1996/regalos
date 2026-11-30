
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
