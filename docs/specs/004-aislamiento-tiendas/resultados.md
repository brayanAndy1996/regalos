# 004 · Resultados

## T2 · Arnés y paquete de `tests/aislamiento` (tester, 2026-11-30)

| Comprobación | Comando | Resultado |
| --- | --- | --- |
| El arnés compila | `tsc -p <tsconfig temporal en el scratchpad que incluye src y test/arnes>` | `tsc=0` |
| Base sin migraciones → «faltan migraciones» | `comprobarMigraciones()` contra `postgres:18-alpine` vacío (contenedor desechable, puerto 55432) | `FaltanMigraciones - faltan migraciones en la base de pruebas: migración 0000_inicial, tiendas, publico.tiendas_activas, esquema pgboss, rol regalos_app, …` |
| `0001_notas_prueba.sql`, siembra y limpieza | Roles y `tiendas` simulados a mano en el contenedor desechable; arnés aplica como migrador (2 veces), siembra y limpia como admin | sin rol `42501`; T2 ve solo su nota; `UPDATE` de la de T1 → 0 filas; `INSERT` con T1 → `42501`; `app.tienda_id` vacío → `22P02`; plataforma ve 2; `app_publico` → `42501`; tras limpiar 0 filas |
| Lint | `pnpm lint` | salida 0 |
| Tipos | `pnpm typecheck` | 18 de 18 tareas en verde |
| Pruebas sin base | `pnpm --filter @regalos/db test` | 2 archivos en verde, 1 omitida (la de 003 sin Postgres) |
| Autoprueba del arnés | `pnpm --filter @regalos/db test:pg` | falla (rojo esperado): `@regalos/config aún no exporta esquemaPruebasDb (spec 004, T3)` |
| Paquete `tests/aislamiento` | `pnpm test` y `pnpm test:pg` | sin archivos de prueba, salida 0 (las pruebas llegan en T6) |

Nota: con `app.tienda_id` fijado antes en la misma sesión y luego revertido, el valor queda en `''` y no ausente (`22P02`, no `42704`); las dos fallan sin devolver filas (CA-4).

## Corrección de H-27 (A-7) y H-28 (A-12) · parte tester (2026-11-30)

Postgres 18 propio (`COMPOSE_PROJECT_NAME=regalos_tester_h28`, puerto 55437, `ENTORNO=prueba`), migraciones reales aplicadas con `pnpm --filter @regalos/db run migrar`.

| Comprobación | Comando | Resultado |
| --- | --- | --- |
| Guarda del arnés sin base (`test/arnes/guarda.test.ts`) | `pnpm --filter @regalos/db test` | 22 de 22 en verde; el archivo falla solo por `arnes.adv.test.ts` (1 en rojo, ver abajo) |
| Guarda del arnés con base (`test/arnes/guarda.pg.test.ts`) | `pnpm --filter @regalos/db test:pg` | 3 de 3 en verde; total 187 de 188: el único rojo es `ronda1.adv.pg.test.ts` › «una tienda no inserta un trabajo en un estado que no sea `created`…» (otro hallazgo, no de esta tarea) |
| Catálogo de políticas (`tests/aislamiento/test/politicas.pg.test.ts`) | `pnpm --filter @regalos/tests-aislamiento test:pg` | 6 archivos, 91 de 91 en verde; las 16 políticas malas (true, NOT false, IS NOT NULL, OR true, missing_ok, PUBLIC, app_publico, regalos_app, dos roles…) fallan con su nombre dentro de una transacción revertida y las migraciones reales pasan |
| Lint | `pnpm lint` | salida 0 |
| Tipos | `pnpm typecheck` | 18 de 18 tareas en verde |

Pendiente: `arnes.adv.test.ts` sigue en rojo (`expected function to throw an error`): pide que `esquemaPruebasDb` de `packages/config` rechace `ENTORNO=produccion`, que es código de producción (rol devops). El arnés ya se niega en `configPruebas`, `limpiar`, `sembrar`, `aplicarNotasPrueba`, `prepararBase` y `limpiarBase`.

## H-24 (A-4) · RLS forzada en `pgboss.job_common` · parte tester (2026-11-30)

Postgres 18 propio (`COMPOSE_PROJECT_NAME=tester004h24`, puerto 55437, `ENTORNO=desarrollo`), migraciones reales con `pnpm --filter @regalos/db run migrar` (incluye `cola/0003_rls_trabajos.sql`). Pruebas nuevas: `packages/db/test/cola-tienda.pg.test.ts` (46), `tests/aislamiento/test/cola-eco.pg.test.ts` (3) y el bloque «H-24 · esquema pgboss» de `politicas.pg.test.ts` (23).

| Comprobación | Comando | Resultado |
| --- | --- | --- |
| Tienda con su `tiendaId` (send e insert en lote) encola; otra tienda, sin `tiendaId`, `data` vacío o null, no UUID, mayúsculas, con espacios, sin guiones, numérico, anidado, lote mixto → `42501` y 0 trabajos | `pnpm --filter @regalos/db test:pg` | 11 archivos, 234 de 234 en verde |
| `ON CONFLICT` por id repetido (propio, en lote y de otra tienda) no inserta ni falla; con `data` ajeno sigue `42501` | ídem | en verde |
| `regalos_cola` toma, completa y falla trabajos con FORCE; `app_tienda` no lee `data` (`42501`), solo ve ids propios, no inserta `state`/`output`/`started_on`/`retry_count` ni hace UPDATE/DELETE (`42501`) | ídem | en verde |
| Las pruebas detectan la falta de RLS | `ALTER TABLE pgboss.job_common NO FORCE/DISABLE ROW LEVEL SECURITY` como admin y `vitest run test/cola-tienda.pg.test.ts`; luego `migrar` la restaura | 24 de 46 en rojo sin RLS; `t|t` tras migrar |
| Eco (`encolarEco`) sigue encolando y revirtiendo; el worker lo completa | `pnpm --filter @regalos/tests-aislamiento test:pg` | 7 archivos, 116 de 116 en verde |
| Catálogo `pgboss`: `job_common` con RLS forzada, INSERT/SELECT de `app_tienda` con `(data ->> 'tiendaId') = (current_setting('app.tienda_id')::uuid)::text`; 14 políticas malas y 5 tablas mal configuradas fallan con su nombre | ídem | en verde |
| Lint | `pnpm lint` | salida 0 |
| Tipos | `pnpm typecheck` (más `tsc --noEmit` ad hoc sobre los 3 archivos de prueba) | 18 de 18 tareas en verde; 0 errores |

## T17 · Cobertura y mutantes de `packages/db` (tester, 2026-11-30)

Postgres 18 propio (`COMPOSE_PROJECT_NAME=regalos-t17`, puerto 55418, `ENTORNO=prueba`, URLs de los 4 usuarios de `usuarios.sh`), migraciones con `pnpm --filter @regalos/db run migrar` como `regalos_migrador`; apagado con `docker compose -p regalos-t17 … down -v` al terminar.

Pruebas nuevas: `packages/db/test/mutantes-t17.pg.test.ts` (119: palabras que controlan la transacción con separadores y comentarios anidados, `ROLLBACK TO`, `PREPARE`, protocolo extendido, `tx` usado al confirmar/revertir, transacción terminada por otra vía, ámbito por envoltorio, contextos forjados, conexión sucia que se destruye, `comprobarConexion`, `cerrarDb`); `packages/config/src/esquema-pruebas-db.t17.test.ts` (4: `produccion` con las 4 URLs nombra solo `ENTORNO`); `tests/aislamiento/test/funciones-definer.pg.test.ts` (3, H-32).

| Comprobación | Comando | Resultado |
| --- | --- | --- |
| `test:pg` de db completo | `pnpm --filter @regalos/db test:pg` | 13 archivos; 360 de 361; **en rojo B-4** de `ronda2.adv2.pg.test.ts` («T2 no lee la nota de T1 con formas… que semgrep no ve»: T2 lee `nota de prueba uno` tras `sql.identifier('set_config')`). Las otras 7 de ese archivo, en verde |
| `test:pg` de aislamiento (incluye H-32) | `pnpm --filter @regalos/tests-aislamiento test:pg` | 8 archivos, 119 de 119 en verde |
| H-32: ninguna función `SECURITY DEFINER` fuera de sistema y extensiones (lista del ADR 0019 vacía) | `vitest run test/funciones-definer.pg.test.ts` | pasa con las migraciones reales (`public`, `publico`, `drizzle`, `pgboss`); la autoprueba en transacción revertida marca `SECURITY/**/DEFINER`, `SECURITY -- …\nDEFINER`, `ALTER FUNCTION … SECURITY DEFINER`, un `PROCEDURE` y un esquema con comillas; no marca un `SECURITY INVOKER` |
| Cobertura db por archivo | `pnpm --filter @regalos/db cobertura --coverage.reportOnFailure` (sale 1 solo por B-4) | líneas 100/100/100/100; ramas: conexion 100, contexto 100, tablas 100, envoltorios 98,5 (221, `?? ''`) |
| Cobertura config | `pnpm --filter @regalos/config cobertura` | salida 0; `esquemas.ts` pasó de 87,5 % de ramas a 100 % |
| Mutantes db (inicial) | `stryker run` con config temporal en scratchpad que solo omite B-4 (`mutantes` no arranca con una prueba en rojo) | 61,46 % (envoltorios 56,27, contexto 72,86, conexion 72,22, tablas 88,24) |
| Mutantes db (final) | ídem | **91,67 %**: envoltorios 93,55, conexion 94,44, contexto 84,29, tablas 88,24; 338 muertos, 14 timeout, 31 sobrevivientes, 1 sin cobertura, todos equivalentes (abajo) |
| Mutantes config | `pnpm --filter @regalos/config mutantes` | 97,70 % (esquemas.ts 98,99; antes 91,92) |
| Lint | `pnpm lint` | **salida 1**: 90 errores, todos en `packages/db/.stryker-tmp/` (sandbox que dejó Stryker; el hook del tester no deja borrarlo). Sin él, `eslint .` de `packages/db` sale 0 |
| Tipos | `pnpm typecheck` (más `tsc --noEmit` ad hoc sobre los 2 archivos `.pg.test.ts`) | 18 de 18 tareas; 0 errores |

Equivalentes (una línea cada uno):
- envoltorios 46 `[\s;]` sin `+`: el bucle quita los separadores de a uno; mismo resultado.
- envoltorios 65 `i > resto.length`: una vuelta más del bucle y devuelve `''` igual.
- envoltorios 66 `return 'Stryker was here!'` en comentario sin cerrar: la primera palabra no está en la lista; se permite igual que con `''`.
- envoltorios 80 `<=`: una cuarta palabra que nadie lee.
- envoltorios 99 `primera === undefined` → `false`: `!has(undefined)` ya devuelve `false`.
- envoltorios 143 (3) resultado del `rollback` fallido (`undefined`, `{}`, `rows` con texto): Drizzle lo descarta.
- envoltorios 149 `objeto === null` → `false`: con `objeto` null, `texto` no es texto y ya se bloquea.
- envoltorios 167 estado `iniciar` permite todo: en ese estado solo corre el `begin` de Drizzle; el `tx` aún no existe.
- envoltorios 172 `default`: sin él la función devuelve `undefined`, falso igual.
- envoltorios 199 `s !== undefined` → `true`: `s.rol` de `undefined` lanza dentro del `try` y devuelve `false`.
- envoltorios 200 `catch {}`: devuelve `undefined`, falso igual; la conexión se destruye.
- envoltorios 221 (2) `rows[0]?.inicio ?? ''`: la consulta siempre devuelve una fila.
- envoltorios 224, 234, 239 estado `''` en vez de `comprobando`/`cerrado`: `permite` trata igual a todo estado que no nombra.
- conexion 37 `query('')`: la consulta vacía también hace ida y vuelta al servidor.
- contexto 16 (2) UUID sin `^` o sin `$`: con largo ≤ 36 y patrón de 36, la regex sin ancla equivale a la anclada.
- contexto 27 largo → `true`: las dos regex ya acotan el largo (36 y 32).
- contexto 48 y 54 (4 cada una) `typeof`/`=== null` → `false` o `&&`: `WeakSet.has` de un primitivo o de `null` es `false` y se lanza igual.
- tablas 16 `uuid('')`: Drizzle usa la clave `tienda_id` como nombre.
- tablas 21 arreglo con un texto: Drizzle descarta lo que no es índice ni restricción.

## T17d · Pruebas al día con la guarda de T17b (tester, 2026-11-30)

Postgres 18 propio (`COMPOSE_PROJECT_NAME=regalos-t17d`, puerto 55419, `ENTORNO=prueba`, URLs de los 4 usuarios de `usuarios.sh`), migraciones con `pnpm --filter @regalos/db run migrar`; apagado con `down -v` al terminar.

Cambios: `ronda2.adv2.pg.test.ts` (B-4: 4 formas por separado más la cadena original, todas con `ContextoAlterado` de mensaje fijo y sin datos de T1), `ronda1.adv.pg.test.ts` («cambiar de rol…» y «RESET ROLE…» ahora esperan `ContextoAlterado`, no `42501`, y conservan la aserción de que no se lee nada y el control de notas), `ayuda.ts` (`esSesionAlterada`, `MENSAJE_SESION_ALTERADA`) y `guarda-sesion.pg.test.ts` (nuevo, 143 pruebas).

La guarda no se exporta (`src/` no se toca): sus pruebas «directas» entran por `enTienda` con `sql.raw`, contra Postgres real. Las sentencias vedadas (8 familias de grafías: `set_config` con mayúsculas, comillas, esquema, `U&"…"` y `UESCAPE`; `SET ROLE`; `SET SESSION AUTHORIZATION`; `SET app.*` y parámetros que cambian el análisis; `RESET`, `DISCARD`, `DO`, `EXECUTE`; cadenas e identificadores antes del `;`; varias sentencias y cuerpos entre `$$`) deben dar `ContextoAlterado` con mensaje fijo, sin llegar a Postgres ni ejecutar nada después, sin `cause`, sin SQL, sin valores y sin el id de la tienda. Las 19 legítimas pasan y se ejecutan (literales, comentarios anidados, alias, `UPDATE … SET`, `SET LOCAL statement_timeout`, `SAVEPOINT`); otras 26 «pasan la guarda» (el error, si hay, es de Postgres con `code`: `;` dentro de literales e identificadores, `E'…\'…'`, `U&"…"` con `\\`, `SET` incompleto, `«local»` entre comillas, etc.). Además: si la función atrapa el error y sigue, el envoltorio igual falla y revierte; la conexión destruida no contamina al envoltorio siguiente; vale en `enPublico`; `UPDATE pg_settings … WHERE name = 'role'` (otra vía a `set_config`) afecta 0 filas en Postgres 18.

| Comprobación | Comando | Resultado |
| --- | --- | --- |
| `test:pg` de db | `pnpm --filter @regalos/db test:pg` | 14 archivos, 508 de 508 en verde (B-4 incluido) |
| `test:pg` de aislamiento | `pnpm --filter @regalos/tests-aislamiento test:pg` | 8 archivos, 119 de 119 en verde |
| Cobertura db por archivo | `pnpm --filter @regalos/db cobertura` | salida 0; líneas 100 % en los 4 archivos; ramas 96,09 % en total (`envoltorios.ts` 95,6 %) |
| Mutantes db | `pnpm --filter @regalos/db mutantes` (completo, 777 mutantes, 58 min) | **87,90 %** (umbral 80): envoltorios 88,10, contexto 84,29, conexion 94,44, tablas 88,24; 629 muertos, 54 timeout, 88 sobrevivientes, 6 sin cobertura |
| Pasada previa solo de la guarda (líneas 100–345, antes de las pruebas de cadenas e identificadores) | `stryker` con config en el scratchpad | 78,50 %; tras las pruebas nuevas, 88,52 % |
| Lint / tipos / suite | `pnpm lint`; `pnpm typecheck`; `tsc --noEmit` ad hoc sobre los 4 archivos de pruebas tocados; `pnpm test` | todo en 0 errores |

Sin hallazgos en la guarda: ninguna variante mala pasó (incluidas `UESCAPE`, `U&"…"` con `\+XXXXXX`, `$etiqueta$…$etiqueta$`, `SET LOCAL SESSION AUTHORIZATION`, `SET "ROLE"`, `UPDATE pg_settings`) y ninguna legítima de la lista fue rechazada. Dos rechazos conservadores, no escapes, que quedan documentados: `SELECT $$set_config$$` (el contenido de una cadena entre dólares se analiza como sentencias) y `SET "session" AUTHORIZATION x` (SQL inválido de todos modos).

Sobrevivientes nuevos (equivalentes o sin camino observable; una línea por grupo):
- `saltarBlancos` 122, 127, 140 (`<=`, `fin <= 0`): una vuelta de más del bucle devuelve el mismo `t.length`; `fin` nunca es 0 porque la porción empieza en `--`.
- `finDeCadena` 151 (`<=`) y 154 (`''` como cierre): una cadena sin cerrar y la `''` doblada producen las mismas fichas (una cadena o dos seguidas).
- `leerEntreComillas` 164, 172, 176, 178: `""` da una o dos fichas con el mismo nombre decodificado; el valor de la ficha `opaco` no se lee; con `barra` falso `\\` se decodifica igual por el reemplazo siguiente; `<` vs `<=` en `0x10ffff` solo cambia un nombre que ninguna comparación usa.
- `fichar` 193, 198, 221, 227: `;` y `'` caen en la rama común con el mismo valor; el texto de la ficha de cadena no se lee. 203, 204, 205, 206, 209, 210: el cuerpo entre `$$` se analiza como sentencia propia con o sin separador de cierre y con o sin límite exacto; la guarda rechaza igual si el cuerpo contiene algo vedado. 213 (`<=`, `true`): una vuelta de más lee `''`. 215 (tercera condición): `u&` sin comilla lee una cadena vacía.
- 239, 240, 245, 268: `esNombre` y el `?.` solo cambian el resultado con fichas que nunca llegan; la cadena de reemplazo no se compara.
- 263 (`false` en la condición de separador): el `;` de cierre final iguala el resultado en las sentencias que se prueban.
- 318, 326, 330, 348, 353, 65, 66, 80, 99, 46, 402 (y 123, 177, 192, 204, 213 sin cobertura): los mismos equivalentes de T17 (resultado del `rollback` fallido que Drizzle descarta, estado `iniciar`, `default`, cuarta palabra, etc.).
- **`comprobarSesion` 366 (8 mutantes), 380, 381, 405, 406, 417, 422**: es la segunda línea de defensa, que antes cazaba `SET ROLE`/`set_config` hechos dentro de la función. Con la guarda de T17b esas sentencias ya no llegan a Postgres, así que ningún SQL que pase por `tx` puede dejar el rol, la tienda o el ámbito cambiados (`UPDATE pg_settings` afecta 0 filas). Sin una vía de escape no hay forma de llegar a esas ramas desde las pruebas, y `src/` no se toca. Para T19: conservarla como defensa en profundidad justificada, o quitarla.

Pendiente de la orquestación: `packages/db/.stryker-tmp` (carpetas `sandbox-*` de Stryker) sigue en disco; el hook del rol tester impide borrarlo (`rm` bloqueado por «solo escribe pruebas y docs/specs/*/resultados.md»). Ya está ignorado por git y por ESLint (T17c), así que no estorba.

## T18 · Verificación final (tester, 2026-11-30)

Postgres 18 propio (`COMPOSE_PROJECT_NAME=regalos-t18`, puerto 55420, `ENTORNO=prueba`), migraciones con el migrador; api y worker levantados con `docker compose -f infra/compose.dev.yml up -d --build migrador api worker` (imágenes reales del `Dockerfile`; el panel y el marketplace no entran en 004). Apagado con `down -v` al terminar. `src/` no cambió desde T17d (`git log 8bedc77..HEAD -- packages/db/src` vacío): cobertura (100 % líneas, ramas 96,09 %) y mutantes (87,90 %) de T17d siguen vigentes y no se repitieron.

### Escenarios ocultos (T8, 6 archivos, 75 pruebas)

Primera corrida (`vitest run` con la config de `holdout/`): 71 de 75; 4 fallos, **los 4 por defectos de los propios ocultos, no del código** (no es sobreajuste: el código se comporta como pide la spec):
- 03 (3 pruebas): esperaban `error instanceof TransaccionTerminada`, pero Drizzle envuelve el error del cliente en `DrizzleQueryError` y la `TransaccionTerminada` va en `cause` (como ya aceptan `pool.pg.test.ts` y `mutantes-t17.pg.test.ts`). Se corrigió la aserción para recorrer la cadena de `cause`; sigue exigiendo que el `tx` escapado no ejecute nada, ni con el pool ocupado por T1.
- 05 (1 prueba): la lista `permitidos` de roles en políticas se escribió antes de que el ADR 0019 fijara `regalos_vistas` (política `tiendas_vistas`, `FOR SELECT TO regalos_vistas USING (estado = 'activa')`, que es lo que sostiene la vista pública, CA-6). Se agregó `regalos_vistas` solo para esa forma exacta (tabla `tiendas`, `SELECT`, sin `WITH CHECK`, `estado = 'activa'`, único rol) y dos formas malas nuevas al detector (`vistas_ancha` sobre `notas_prueba`, `vistas_escribe` con `UPDATE`) que deben marcarse.
Segunda corrida: 6 archivos, **75 de 75** en verde. Pasaron a regresión con `git mv` a `tests/aislamiento/test/regresion/NN-….pg.test.ts` (más `comun.ts`); se retiraron `vitest.config.ts` y `tsconfig.json` de `holdout/` (su README apunta a la nueva ruta); `drizzle-orm` 0.45.4 (ya en el lockfile) se agregó a las dependencias de `@regalos/tests-aislamiento`.

### Suites

| Comprobación | Comando | Resultado |
| --- | --- | --- |
| `test:pg` de db | `pnpm --filter @regalos/db test:pg` | 14 archivos, 508 de 508 |
| `test:pg` de aislamiento (con regresión) | `pnpm --filter @regalos/tests-aislamiento test:pg` | 14 archivos, 194 de 194 (119 + 75) |
| Unitarias, hooks y reglas | `pnpm test` (21 tareas), `pnpm test:hooks`, `pnpm reglas` | 21/21; 38/38; semgrep y gitleaks sin violaciones |
| Lint y tipos | `pnpm lint` (salida 0); `pnpm typecheck` (18/18); `tsc --noEmit` ad hoc sobre `regresion/` | 0 errores |

### Criterios con evidencia

| CA | Evidencia |
| --- | --- |
| CA-1, CA-2 | `co-09.pg.test.ts` y `en-tienda.pg.test.ts`; ocultos 01 (filtros amplios, `RETURNING`, `INSERT … SELECT`, subconsultas) |
| CA-3 | `sin-envoltorio.pg.test.ts`, `pool.pg.test.ts` (conexión devuelta con `current_user = regalos_app` y `app.tienda_id` vacío); oculto 03; `curl localhost:33000/api/salud` antes y después de la suite y del encolado → `{"estado":"ok","base":"ok"}` (api como `regalos_app`) |
| CA-4 | `en-tienda.pg.test.ts`; oculto 06 (ausente, vacío, inválido) |
| CA-5 | `pool.pg.test.ts` (40 `enTienda` simultáneos, pool de 10) y oculto 03 con el pool ocupado |
| CA-6 | `en-publico.pg.test.ts`, `co-09.pg.test.ts`; oculto 04 (`app_publico` solo `SELECT` en `publico`) |
| CA-7 | `en-plataforma.pg.test.ts`; regla de lint de importación en `pnpm lint` |
| CA-8 | `errores.pg.test.ts`, `ronda2.adv2.pg.test.ts`: `codigo: "42501"`, sin nombre de tienda, ids ni `detail` |
| CA-9 | `catalogo.pg.test.ts`; oculto 05 (tabla sin `FORCE`, vistas, particiones, columnas sueltas) |
| CA-10 | `roles.pg.test.ts`; oculto 04 |
| CA-11 | pruebas de semgrep de `packages/config` y `contexto.tipos.test.ts` dentro de `pnpm test`; `pnpm reglas` sin violaciones |
| CA-12 | `pnpm lint` y `pnpm typecheck` en 0; `apps/api/src/eco.ts` no existe; `exportaciones.test.ts` (sin `obtenerDb`, `obtenerPool`, `urlBase`); con api y worker reales: script `encolarEco` con `enPlataforma` (origen `verificacion-final`) → confirmado: `{"trabajoId":"40a8209e-…"}`, estado `completed` en `pgboss.job`; con `fallar: true` → «rollback solicitado» y 0 filas con ese mensaje; el worker registró `prueba.eco.procesado` con ese `trabajoId` |

Sin hallazgos de código. Observación para T19/orquestación: `docker compose … up migrador` ya corría con las URLs de `compose.dev.yml` sin cambios; `pnpm --filter @regalos/db run migrar` fuera de Docker necesita `DATABASE_URL` del migrador (no la de `regalos_app`).

## T19a · `comprobarSesion` alcanzada y supuestos de lectura del SQL (tester)

Postgres 18 propio (`COMPOSE_PROJECT_NAME=regalos_t19a`, puerto 5543, solo el servicio `postgres`, apagado con `down -v`); migraciones con `DATABASE_URL` del migrador. Archivo nuevo: `packages/db/test/comprobar-sesion.pg.test.ts`. No se tocó `src/`; no se corrieron mutantes (T19b).

| Comprobación | Comando | Resultado |
| --- | --- | --- |
| (1) Funciones de la base (`t19a_cambia_rol`, `_tienda`, `_ambito`; admin, `EXECUTE` solo a `app_*`, creadas y borradas en la prueba) dentro de `enTienda(T2)`, `enPlataforma` y `enPublico`, 18 alteraciones sin restaurar | `pnpm exec vitest run --config vitest.pg.config.ts test/comprobar-sesion.pg.test.ts` (en `packages/db`) | verde: `ContextoAlterado` de mensaje fijo y sin `cause` (la función sí corrió: la guarda no la vio), nota insertada antes sin confirmar, backend de la conexión terminado (`pg_stat_activity`), envoltorio siguiente limpio; control: una función que deja la sesión igual se confirma |
| (2) `SET [LOCAL\|SESSION] client_encoding …` y `SET [LOCAL\|SESSION] NAMES …` (27 variantes: mayúsculas, comillas, `U&"…"`, comentarios, `;`, `$$`, `enPlataforma`, `enPublico`) | ídem | **rojo, esperado hasta T19b**: 27 fallos, todos porque la sentencia llega a Postgres y corre (`esSesionAlterada` falso); las 10 variantes legítimas (literal, comentario, alias, CTE `names`, `SHOW`, `current_setting`) pasan |
| (3) `standard_conforming_strings` como `regalos_app` (`SHOW`), en `pg_db_role_setting` (base y roles) y dentro de los tres envoltorios (`on`, `length('a\nb') = 4`, `client_encoding = UTF8`) | ídem | verde (5 de 5) |
| Resto de `test:pg` | `pnpm --filter @regalos/db test:pg`; `pnpm --filter @regalos/tests-aislamiento test:pg` | db: 543 verdes y los 27 rojos de (2); aislamiento: 194 de 194 |
| Lint y tipos | `pnpm lint`; `pnpm typecheck` | 0 errores; 18/18 |

Mutantes de `comprobarSesion` que quedan sin matar (equivalentes): `!s` (el `SELECT` sin `FROM` siempre trae una fila) y `s.inicio !== inicio` (una transacción abierta no cambia su `transaction_timestamp`; terminarla y abrir otra lo impide la guarda, que lanza `ContextoAlterado` antes de `comprobarSesion`).

## T19 · Re-revisión (arquitecto, 2026-11-30)

**Aprobada.** Lo devuelto quedó cerrado:

| Punto | Evidencia |
| --- | --- |
| Guarda con `client_encoding` y `names` (T19b) | `PARAMETROS_VEDADOS` en `envoltorios.ts` (commit `3bc2c8b`); ADR 0019 lo lista. Según el informe de backend, las 27 variantes de T19a (2) pasaron a verde con el resto de `test:pg` |
| `comprobarSesion` alcanzada (T19a) | `comprobar-sesion.pg.test.ts`: 18 alteraciones por funciones de la base en los tres envoltorios; quedan 2 mutantes equivalentes, justificados arriba |
| Límite del job `mutantes` (T19c) | `timeout-minutes: 150` en `ci-completo.yml` (commit `cdc16ee`): más del doble de los 58 min medidos para db |
| Mutantes y cobertura de db tras T19b | Según el informe de backend: mutantes **89,09 %** (umbral 80) y cobertura ≥ 90 % por archivo. No hay salida guardada (el informe de cobertura en disco es de antes de T19b); la confirma el job `mutantes` del CI completo en T20 (`break: 80`, `perFile` 90) |
| CA-1 a CA-12 | Cada uno con evidencia en la tabla de T18; T19a y T19b no cambian ninguno (solo la guarda, defensa del riesgo conocido) |
| ADR 0019 y «Riesgos conocidos» | Reflejan el estado final: guarda con los parámetros vedados, `comprobarSesion` conservada, supuestos de lectura del SQL probados, riesgo (a) con propuesta para T21 (H-36) |
