# 028 · Cierre
Fusión: PR #8, 2026-12-21 (merge `1a53520` a `main`, con merge y no squash; 21:34 hora de Lima, que es 02:34 UTC del 22; «Verificación final» en verde tras un único reintento de «Mutantes · API» por H-64)
Decisiones: medidas de CI en `.github/medidas-ci.json`, con `forzado: true` en las filas de mutantes (ADR 0023); `scripts/ci-tiempos.mjs` exige timeout ≥ 1,5 × medida y «Verificación final» sale en rojo si un job usa más del 80 % de su timeout, aunque el job termine en verde (decisión del usuario: aprobar el job; rojo en «Verificación final»); `scripts/ci-ocultos.mjs` exige una fila «EO-n ↔ CA-…» en `resultados.md` por cada oculto y que compile con su `tsconfig.json` autónomo; la comprobación de tipos no habría atrapado los ocultos defectuosos de 004 y 005, solo exige que la revisión quede escrita.
Hallazgos: 4 (b/m/a: 3/1/0), H-62 a H-65 en `docs/specs/HALLAZGOS.md`. H-62 (baja): la regla `regalos/dinero-sin-flotantes` marca `toFixed` en `scripts/ci-tiempos.mjs` (falso positivo; se reporta, la regla no se tocó). H-63 (baja): el hook de rol bloquea un comando Bash que nombra la carpeta de ocultos, aunque no la lea. H-64 (media): flaqueo de ADV2-11 en `apps/api` bajo cobertura en el runner; corregido en `03145a5`. H-65 (baja): la sesión no puede borrar ramas en GitHub (403).
Ajustes a la fábrica: esta spec es el ajuste (ADR 0023, guardas de CI y documentación de alcance 5 en `docs/03-arquitectura.md`, `docs/04-metodologia.md`, `docs/specs/_plantilla/tasks.md` y `.claude/agents/devops.md`, `.claude/agents/tester.md`). T11 no añade ajuste nuevo.
Pendiente: las ramas de prueba `prueba/028-timeout-sin-medida` y `prueba/028-oculto-sin-fila` siguen en `origin` (H-65); las borra el usuario, la sesión no puede.

## Verificación en CI (PR #8, merge `1a53520`, corrida 50932859982)
| Job | Duración | Timeout | Uso | Resultado |
| --- | --- | --- | --- | --- |
| Mutantes · db | 108,0 min | 240 | 45 % | verde (en 005 la medida fue ≈ 139 min; la cota alta de `medidas-ci.json` no se cambió) |
| Mutantes · aplicación | 41,2 min | 75 | 55 % | verde |
| Mutantes · API | 31,0 min | 55 | 56 % | verde (máximo de la corrida) |
| Mutantes · config | 2,8 min | 10 | 28 % | verde |
| Aislamiento, E2E y escenarios ocultos | 5,5 min | 25 | 22 % | verde |
| Integración con Docker | 2,9 min | 25 | 12 % | verde |
| Verificación final | — | — | — | verde; «Tiempos de CI respaldados: 6 de 6»; ningún job pasó del 80 % |

CA-10 (en GitHub, con ramas desechables que se borran al terminar; ver «Pendiente»):
- Tiempos en rojo: corrida 50932434674 sobre `prueba/028-timeout-sin-medida` (db con `timeout: 200`): `packages/db: timeout 200 < 1,5 × 139,2 = 208,8`, «Tiempos de CI respaldados: 5 de 6», «Verificación final» en rojo.
- Ocultos en rojo: corrida 50932611717 sobre `prueba/028-oculto-sin-fila`: `090: EO-2 sin fila «EO-2 ↔ CA-…» en resultados.md`.
- Verde con el cambio revertido: corrida 50932859982 (PR #8).

Pruebas corridas en T10 (`docs/specs/028-tiempos-ci-y-ocultos/resultados.md`): `pnpm test:hooks` 89 de 89 (33 de `ci-tiempos.test.mjs` y 18 de `ci-ocultos.test.mjs`), `pnpm lint` y `pnpm typecheck` en verde, API con Postgres propio 388 de 388.

## Métricas
Horas: ≈ 2,8 h de reloj de `4dfcd6b` (aprobación, 2026-12-21 23:52 UTC) a `04ed483` (T10, 02:39 UTC). La redacción (`a71d061`, 2026-12-01) y la pausa de 20 días sin commits no cuentan como horas de trabajo; desde esa primera `docs(028)` son ≈ 493 h de reloj · Costo/tokens: n/d (se toma del uso de la sesión) · Escalamientos: n/d (no hay registro en `tasks.md`; confirmar) · Hallazgos (b/m/a): 3/1/0 · Rendimiento a la primera: n/d (no hay registro por tarea; el PR #8 tuvo un reintento de CI por H-64) · Mutantes muertos: n/a (scripts de CI cubiertos por pruebas de caja negra: 33 + 18 en `test:hooks`) · Defectos escapados: 0 (se actualiza si aparecen)
