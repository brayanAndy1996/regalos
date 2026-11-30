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
