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
