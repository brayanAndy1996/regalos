# 004 · Cierre
Fusión: PR #4, 2026-11-30 (merge `9f8b9ba` a `main`, con merge y no squash; CI completo en verde)
Decisiones: `tiendaId` a la sesión con `set_config('app.tienda_id', $1, true)` parametrizado y UUID validado al construir el contexto; el worker usa `enPlataforma` con contexto de sistema, pg-boss conecta como `regalos_cola` y `app_*` solo insertan trabajos; pruebas contra Postgres 18 real en Docker (local y servicio en CI 2); el arnés crea y borra T1 y T2 en cada corrida, el seed queda en 007; tabla de prueba `notas_prueba` declarada con `tablaDeTienda` en una migración solo de prueba.
Hallazgos: 15 (b/m/a: 3/11/1), H-23 a H-37 en `docs/specs/HALLAZGOS.md`. Rondas adversariales: 2 (T13 y T15).
Ajustes a la fábrica: `2137c65` (el orquestador fusiona el PR a `main` cuando el CI está en verde, 2026-11-30). Pendiente, T21 (arquitecto, condicional): un cambio o spec D por cada hallazgo medio o alto (H-23 a H-28, H-30 a H-32, H-35 a H-37) y los ataques nuevos en `ATAQUES.md`.

## Verificación en CI (PR #4, CI completo)
| Job | Duración | Resultado |
| --- | --- | --- |
| Cobertura y mutation testing | 64 min (13:44 a 14:48 UTC) | verde |
| Aislamiento, E2E y ocultos | 1 min 12 s | verde; ocultos 75 de 75 |
| Integración con Docker | 2 min 37 s | verde |

Pruebas y umbrales medidos:
- `@regalos/db`: `test:pg` 570 pruebas en verde; mutantes 89,09 % (umbral 80 %); cobertura 100 % líneas y 96 % ramas (informe local del backend; el job de CI aplica `perFile` 90).
- `tests/aislamiento`: `test:pg` 194 pruebas en verde (119 de la suite y 75 de los ocultos pasados a regresión).
- `@regalos/config`: mutantes 97,70 %.
- Los mutantes de db tardaron 58 min en local; el límite del job `mutantes` quedó en 150 min (T19c), y el job de CI tardó 64 min con config y las dos coberturas.

## Métricas
Horas: ≈ 13,2 h de reloj (de `5d2e655`, 00:29 UTC, a `fc7847e`, 13:44 UTC, según `git log`; no separa horas activas) · Costo/tokens: n/d (se toma del uso de la sesión) · Escalamientos: 0 · Hallazgos (b/m/a): 3/11/1 · Rendimiento a la primera: n/d (no hay registro por tarea; 7 de 28 filas nacieron de una devolución: T17b-d, T19a-c y T20a) · Mutantes muertos: 89,09 % (db) · 97,70 % (config) · Defectos escapados: 0 (se actualiza si aparecen)

Pendiente de confirmar: `pnpm dev:docker:limpiar` una vez en local para quitar volúmenes viejos (`plan.md`, Riesgos); el registro no dice que se haya corrido.
