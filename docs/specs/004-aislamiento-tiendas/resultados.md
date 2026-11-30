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
