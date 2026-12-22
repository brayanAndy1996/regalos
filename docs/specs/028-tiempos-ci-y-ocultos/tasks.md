# 028 · Tareas

<!-- Cada tarea en 6 líneas o menos. Contexto = rutas exactas (y sección) que el agente lee; nada más. -->
<!-- Nivel D: sin escenarios ocultos ni adversario. Las pruebas de los dos scripts (CA-1 a CA-9) son la evidencia y van primero. -->
<!-- Todo commit lleva el trailer «Rol: <rol>» del rol que escribió sus archivos (ADR 0017); un commit no mezcla roles. -->
<!-- Devops no escribe resultados.md (hook): deja comando, salida final, código y duración en su reporte y el tester lo transcribe. -->

| ID | Rol | Modelo · esfuerzo | Depende de | TDD | ADV | ∥ | Estado |
| --- | --- | --- | --- | --- | --- | --- | --- |
| T1 | tester | Sonnet · medium | — | sí | — | T2, T3, T7 | hecha |
| T2 | tester | Sonnet · medium | — | sí | — | T1, T3, T7 | hecha |
| T3 | devops | Sonnet · medium | — | — | — | T1, T2, T7 | hecha |
| T4 | tester | Haiku · low | T3 | — | — | T6, T7 | hecha |
| T5 | devops | Sonnet · medium | T1, T3, T4 | sí | — | T6, T7 | hecha |
| T6 | devops | Sonnet · medium | T2 | sí | — | T4, T5, T7 | hecha |
| T7 | arquitecto | Sonnet · medium | — | — | — | T1–T6 | hecha |
| T8 | arquitecto | Sonnet · medium | T5, T6, T7 | — | — | T9 | hecha |
| T9 | orquestador | — | T5, T6, PR abierto | — | — | T8 | hecha: PR #8 fusionado (`1a53520`); corridas rojas en `resultados.md`; las dos ramas desechables las borra el usuario (H-65) |
| T10 | tester | Sonnet · medium | T1–T9 | — | — | — | pendiente |
| T11 | devops | Haiku · medium | T10 | — | — | — | pendiente |

**Medidas iniciales** (para T3; de 005, salvo las dos que mide T3):

| Fila | `timeout` hoy | Minutos | Evidencia | ≥ 1,5× | Uso |
| --- | --- | --- | --- | --- | --- |
| `mutantes` · `packages/db` | 240 | ≈ 139 | la de 005 (URL de Actions o `005/resultados.md`; la ubica T3) | 208,5 ✓ | 58 % |
| `mutantes` · `packages/aplicacion` | 75 | ≈ 41 | ídem | 61,5 ✓ | 55 % |
| `mutantes` · `apps/api` | 55 | ≈ 31 | ídem | 46,5 ✓ | 56 % |
| `mutantes` · `packages/config` | 10 | ≈ 3 | ídem | 4,5 ✓ | 30 % |
| `integracion-docker` | 25 | ≈ 3 (005) → medir en T3 | `docs/specs/028-tiempos-ci-y-ocultos/resultados.md` | 4,5 ✓ | 12 % |
| `aislamiento-e2e` | 25 | ≈ 6 (005) → medir en T3 | ídem | 9,0 ✓ | 24 % |

### T1 · Pruebas de `ci-tiempos.mjs`
Contexto: `docs/specs/028-tiempos-ci-y-ocultos/spec.md` (CA-1 a CA-4), `plan.md` §Contratos (`medidas-ci.json`, `ci-tiempos.mjs`), `scripts/test/verificar-rutas-rol.test.mjs` (solo el arnés)
Hacer: `scripts/test/ci-tiempos.test.mjs`: flujos, medidas y `jobs.json` inventados en `os.tmpdir()` con `--raiz`/`--flujo`/`--medidas`/`--corrida`; cada caso de CA-2 a CA-4 con su mensaje exacto y su salida; CA-1 contra el repositorio real (`6 de 6`); una prueba de fila comentada (huérfana) y una de forma de YAML no reconocida (salida 2).
Hecho cuando: `node --test scripts/test/ci-tiempos.test.mjs` corre y falla porque el script no existe; `pnpm lint` en verde.
Escalamientos: —

### T2 · Pruebas de `ci-ocultos.mjs`
Contexto: `spec.md` (CA-5 a CA-9), `plan.md` §Contratos (`ci-ocultos.mjs`), `scripts/test/verificar-rutas-rol.test.mjs` (solo el arnés)
Hacer: `scripts/test/ci-ocultos.test.mjs` con la 090 de CA-5 a CA-7 en un árbol de `os.tmpdir()` (`--raiz`), `tsconfig.json` autónomo y EO sin `import`; CA-8 revisa stdout y stderr de cada caso (sin `CANARIO-028`, sin texto de `tsc` ni `TS<código>`); CA-6 con carpetas `_plantilla`, 003 y una sin `EO-*`; CA-9 contra el repositorio real (`--indice` y `--tipos`).
Hecho cuando: `node --test scripts/test/ci-ocultos.test.mjs` corre y falla porque el script no existe; `pnpm lint` en verde.
Escalamientos: —

### T3 · Medidas iniciales
Contexto: `plan.md` §Contratos (`medidas-ci.json`), tabla «Medidas iniciales» de arriba, `.github/workflows/ci-completo.yml` (jobs `integracion-docker`, `aislamiento-e2e`, `mutantes`)
Hacer: medir `integracion-docker` y `aislamiento-e2e` con `CI=true` y la corrida completa del job (instalar, compilar, preparar y correr; log con `tee` a disco); ubicar la evidencia de 005 de cada fila de mutantes (URL del job en Actions con `gh api`, o la línea de `docs/specs/005-acceso-y-sesiones/resultados.md` §T19) y confirmar que no reutilizó resultados de Stryker (H-49); escribir `.github/medidas-ci.json` con las seis filas.
Hecho cuando: el JSON tiene seis filas con `forzado: true` en mutantes; tu reporte trae, por cada job medido, comando, últimas líneas, código de salida y duración, para que T4 los copie.
Escalamientos: si una fila de mutantes no puede respaldarse como forzada, no pongas `true`: para y avísale al orquestador (volver a medir db cuesta ≈ 2,5 h).

### T4 · Medidas en `resultados.md`
Contexto: el reporte de T3 (lo pasa el orquestador), `docs/specs/_plantilla/resultados.md`
Hacer: crear `docs/specs/028-tiempos-ci-y-ocultos/resultados.md` con la sección «Medidas de CI (T3)»: por job, comando, salida final, código y duración, tal como vienen en el reporte.
Hecho cuando: la ruta existe y nombra los dos jobs con su duración (evidencia de `medidas-ci.json`).
Escalamientos: —

### T5 · `ci-tiempos.mjs` y sus pasos en CI 2
Contexto: `plan.md` §Contratos (`ci-tiempos.mjs`, Jobs), `docs/adr/0023-respaldo-mecanico-de-tiempos-ci-y-ocultos.md` §Decisión, `.github/workflows/ci-completo.yml` (jobs `cambios` y `verificacion-final`)
Hacer: el script según el contrato; paso estático junto a `ci-matriz-mutantes.sh`; en `verificacion-final`, checkout, `permissions: actions: read`, `gh api` de los jobs del intento y `--corrida` con `--resumen "$GITHUB_STEP_SUMMARY"`.
Hecho cuando: `pnpm test:hooks` en verde (CA-1 a CA-4); `node scripts/ci-tiempos.mjs` imprime `Tiempos de CI respaldados: 6 de 6`; `pnpm lint` y `pnpm typecheck` en verde; el reporte trae la salida de una corrida local del paso de `cambios` con `CI=true` (la de `verificacion-final` se ve en el PR, T9).
Escalamientos: —

### T6 · `ci-ocultos.mjs` y sus pasos en CI 1
Contexto: `plan.md` §Contratos (`ci-ocultos.mjs`, Jobs) y §Riesgos (hook), ADR 0023 §Decisión, `.github/workflows/ci-liviano.yml` (jobs `cambios`, `rutas-por-rol`, `liviano`)
Hacer: el script según el contrato, sin leer el contenido de ningún oculto; `--indice` en «Rutas por rol»; `--tipos` en `liviano` después de Build; filtro de `cambios` que cuenta `docs/specs/*/holdout/**` como código.
Hecho cuando: `pnpm test:hooks` en verde (CA-5 a CA-9); `pnpm lint` y `pnpm typecheck` en verde; el reporte trae la salida de `--indice` y `--tipos` sobre el repositorio real con `CI=true`.
Escalamientos: si el hook bloquea un comando tuyo por la palabra del canario, hallazgo; no lo esquives.

### T7 · Documentación
Contexto: `spec.md` §Alcance 5, `docs/adr/0023-respaldo-mecanico-de-tiempos-ci-y-ocultos.md`, `docs/specs/_plantilla/tasks.md` (comentarios), `.claude/agents/devops.md`, `.claude/agents/tester.md`, `docs/04-metodologia.md` §Reglas automáticas y §CI de dos niveles, `docs/03-arquitectura.md` §3
Hacer: dos filas nuevas en Reglas automáticas (tiempos y ocultos) y en §3; en la plantilla y en `devops.md`, que todo `timeout` nuevo o cambiado lleva su fila en `medidas-ci.json` y que un rojo del 80 % se arregla midiendo; en la plantilla y en `tester.md`, que la tarea de ocultos deja `holdout/tsconfig.json` y una fila `EO-x ↔ CA-y: sin contradicción` por EO.
Hecho cuando: los cinco archivos citan el ADR 0023 y ninguno dice que la guarda atrapa una contradicción de fondo (H-50 queda en el límite).
Escalamientos: —

### T8 · Hallazgos con su ajuste
Contexto: `docs/specs/HALLAZGOS.md` (filas H-35, H-49, H-50, H-54), `git log` de la rama (commits de T5, T6 y T7)
Hacer: en cada fila, el commit del ajuste (T5 para H-35, H-49 y H-54; T6 para H-50) y, en H-50, que la contradicción de fondo sigue sin guarda.
Hecho cuando: las cuatro filas tienen sha corto y apuntan a 028 (parte de CA-11).
Escalamientos: —

### T9 · Ramas desechables y PR (CA-10)
Contexto: `spec.md` CA-10, `plan.md` §Contratos (Jobs)
Hacer: desde la sesión principal, `prueba/028-timeout-sin-medida` (db con `timeout: 200`, un commit `Rol: devops`) y CI completo a mano; `prueba/028-oculto-sin-fila` con la 090 de CA-5 (commit `Rol: arquitecto` con `spec.md`, commit `Rol: tester` con `holdout/` y `resultados.md`, para que el rojo sea de la guarda y no de rutas); borrar ambas ramas.
Hecho cuando: enlaces de las dos corridas rojas con su `::error::` y de la «Verificación final» verde del PR con cada duración contra su `timeout`; `git ls-remote` ya no lista las ramas.
Escalamientos: —

### T10 · Verificación
Contexto: `spec.md` (CA), `docs/specs/_plantilla/resultados.md`, reportes de T5 y T6 y enlaces de T9
Hacer: correr `pnpm test:hooks`, `pnpm lint` y `pnpm typecheck`; dejar en `resultados.md` la evidencia de CA-1 a CA-11 y los logs de los pasos de CI de T5 y T6.
Hecho cuando: cada CA con comando o enlace, salida y resultado; CA-11 en verde.
Escalamientos: —

### T11 · Cierre
Contexto: `docs/specs/_plantilla/cierre.md`, `docs/specs/METRICAS.md`, `docs/specs/ESTADO.md`
Hacer: `cierre.md`, fila de métricas y línea de ESTADO (sigue 006-dinero-y-envio); push al PR.
Hecho cuando: en el PR, «Rutas por rol», «Verificación final» y la guarda de la corrida en verde; la fusión la hace el orquestador.
Escalamientos: —
