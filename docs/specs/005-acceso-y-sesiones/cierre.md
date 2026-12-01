# 005 · Cierre
Fusión: PR #6, 2026-12-01 (merge `66e8afe` a `main`, con merge y no squash; CI completo en verde, cabeza `5eb4a4b`; «Verificación final» en verde)
Decisiones: cookie de sesión y guard global en la API (T12); migración `0003_acceso` con el rol `app_acceso` y `enAcceso` (T10); columnas que inserta la aplicación con el Reloj y defaults de la base según ADR 0020; `textoLibre` y `Contrasena` rechazan sustitutos UTF-16 sueltos según ADR 0021 (T18a); tope de sesión de 90 días para todos los roles (PA-2); la E2E de la cookie corre en `integracion-docker` (H-53 resuelto).
Hallazgos: 17 (b/m/a: 9/8/0), H-38 a H-54 en `docs/specs/HALLAZGOS.md`. Riesgos aceptados: H-45 y H-47 (pruebas de caracterización, T18c). Hallazgo de escenario corregido: H-50 (2 ocultos con defecto propio del escenario).
Rondas adversariales: 2 (T15 y T17).
Ajustes a la fábrica: pendiente, T24 (arquitecto, paso 11): un cambio o spec D por cada hallazgo medio (H-38, H-42, H-43, H-44, H-48, H-49, H-51, H-52) y los ataques nuevos en `ATAQUES.md`. Sin commit de ajuste todavía.

## Verificación en CI (PR #6, cabeza `5eb4a4b`, CI completo)
| Job | Duración | Resultado |
| --- | --- | --- |
| Mutantes · db | 139 min (03:15 a 05:34 UTC) | verde; 87,49 % medido en T19 |
| Mutantes · aplicación | 41 min (03:15 a 03:56 UTC) | verde; 96,77 % medido en T22f |
| Mutantes · API | 31 min (03:15 a 03:46 UTC) | verde; 98,25 % |
| Mutantes · config | 3 min (03:15 a 03:18 UTC) | verde; 96,17 % |
| Integración con Docker | 3 min (03:15 a 03:18 UTC) | verde; con la E2E de la cookie en Chromium (`playwright install --with-deps`); resuelve H-53, corre en el runner |
| Aislamiento, E2E y escenarios ocultos | 6 min (03:15 a 03:22 UTC) | verde; ocultos 65 de 65 |
| Lint, reglas, tipos, build y pruebas | 1,5 min | verde |
| Verificación final | 3 s | verde |

Pruebas y umbrales medidos:
- `@regalos/db`: `test:pg` 839 pruebas en verde; mutantes 87,49 % (T19).
- `@regalos/aplicacion`: 300 pruebas en verde; mutantes 96,77 % (T22f).
- `@regalos/api`: 388 pruebas en verde; mutantes 98,25 %.
- `tests/aislamiento`: 371 pruebas en verde.
- `tests/e2e`: 5 pruebas en verde (la de la cookie, en Chromium).
- `@regalos/config`: mutantes 96,17 %.

Timeouts de CI actuales: db 240, aplicación 75, API 55, config 10, `integracion-docker` 25. La medida de T22f deja `integracion-docker` holgado (≈ 3 min medidos contra 25); no se cambia en este cierre. Los de aplicación (41 min) y API (31 min) salen de la medida de T22f con margen de ≥ 1,5.

## Métricas
Horas: ≈ 11,0 h de reloj (de `a194a14`, 2026-11-30 16:16 UTC, a `5eb4a4b`, 2026-12-01 03:14 UTC, según `git log`). No separa horas activas: los huecos de 110 y 107 min entre commits (T18 a T19 y T19 a T19c) no se distinguen de esperas de mutantes locales, así que no se descuentan · Costo/tokens: n/d (se toma del uso de la sesión) · Escalamientos: n/d (no hay registro en `tasks.md`; confirmar) · Hallazgos (b/m/a): 9/8/0 · Rendimiento a la primera: n/d (46 encabezados de tarea: 24 del plan y 22 añadidas durante la ejecución; no hay registro por tarea) · Mutantes muertos: 87,49 % (db) · 96,77 % (aplicación) · 98,25 % (API) · 96,17 % (config) · Defectos escapados: 0 (se actualiza si aparecen)
