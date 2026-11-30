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
