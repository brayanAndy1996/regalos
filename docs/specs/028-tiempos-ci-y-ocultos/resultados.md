# 028 · Resultados

<!-- Evidencias de cada criterio. Sin tope. Ningún agente lo lee para trabajar. -->

## Medidas de CI (T3)

Evidencia: corrida 46567183793 de `ci-completo.yml` en el PR #6 (spec 005), 2026-12-01, todos los jobs en éxito.

| Job | Medida | Código | Duración | Evidencia |
| --- | --- | --- | --- | --- |
| `mutantes` · `packages/db` | job 142369018035 | éxito | 139,2 min | «Final mutation score 87,26» |
| `mutantes` · `packages/aplicacion` | job 142369018028 | éxito | 40,9 min | puntaje 96,77 |
| `mutantes` · `apps/api` | job 142369018010 | éxito | 30,6 min | puntaje 98,25 |
| `mutantes` · `packages/config` | job 142369018093 | éxito | 3,1 min | puntaje 96,33 |
| `integracion-docker` | job 142369017921 | 0 | 3,0 min (03:15:40 → 03:18:40 UTC) | 5 passed (4.7s) |
| `aislamiento-e2e` | job 142369017953 | 0 | 6,2 min (03:15:38 → 03:21:52 UTC) | 371 passed (371) |

### Mutantes (`forzado: true`)

- Comando: `scripts/ci-mutantes.sh` → `pnpm run mutantes` = `stryker run`, sin `--incremental` (ninguna config ni `package.json` lo activa; Stryker 10 solo lo activa por flag de CLI).
- El log de cada job arranca en 0/N mutantes: db 0/905, aplicación 0/558, API 0/401, config 0/601. Por eso `forzado: true` está respaldado: no se reutilizaron resultados previos.
- `005/resultados.md` registra 155 min de una corrida local de `packages/db` con contención; la cifra del runner (139,2 min) es la que vale.

### `integracion-docker`

- Comando: `docker compose … up --build -d` y luego E2E con `pnpm --filter @regalos/tests-e2e run test:e2e`.
- Últimas líneas:
  ```text
  ✓ 5 [chromium] › acceso-cookie.spec.ts…
  5 passed (4.7s)
  Bajar todo: OK
  ```
- Código de salida: 0. Duración: 3,0 min.

### `aislamiento-e2e`

- Comando: `pnpm test:pg`.
- Últimas líneas:
  ```text
  Test Files  21 passed (21)
  Tests  371 passed (371)
  ```
- Código de salida: 0. Duración: 6,2 min.

Nota: las dos últimas filas vienen del runner de la misma corrida, no de una medida local (aquí Docker no está levantado y `cdn.playwright.dev` está bloqueado).

## Verificación (T10, tester, 2026-12-22)

Rama `claude/cool-einstein-1mqglr` en `ce8505b` (incluye el PR #8 fusionado, `1a53520`, y el ajuste de robustez `03145a5`), sin cambios sin comprometer.

### Resumen

| Comprobación | Comando | Salida |
| --- | --- | --- |
| Pruebas de hooks y scripts | `pnpm test:hooks` | código 0: `# tests 89`, `# pass 89`, `# fail 0` |
| `ci-tiempos.test.mjs` | `node --test scripts/test/ci-tiempos.test.mjs` | `# tests 33`, `# pass 33`, `# fail 0` |
| `ci-ocultos.test.mjs` | `node --test scripts/test/ci-ocultos.test.mjs` | `# tests 18`, `# pass 18`, `# fail 0` |
| Lint | `pnpm lint` | código 0 |
| Tipos | `pnpm typecheck` | código 0: `Tasks: 18 successful, 18 total` (17 en caché de turbo: el código no cambió desde su última corrida en verde) |
| API con Postgres propio | `pnpm --filter @regalos/api test:pg` (abajo) | código 0: `Test Files  13 passed (13)`, `Tests  388 passed (388)` |

Los 89 de `test:hooks` incluyen los 33 + 18 de los dos scripts nuevos más las pruebas de los hooks y de «Rutas por rol»; por CA (casos con prefijo `CA-n` en el nombre): CA-1 ×4, CA-2 ×5, CA-3 ×14, CA-4 ×15, CA-5 ×3, CA-6 ×10, CA-7 ×10, CA-8 ×6, CA-9 ×2. Un caso `CA-11` de la salida es de otra spec (hook de rutas) y no cuenta aquí. Logs completos: `/tmp/claude-0/t10-hooks.log`, `t10-lint.log`, `t10-tipos.log`, `t10-api-pg.log`.

### Contra el repositorio real

```text
$ node scripts/ci-tiempos.mjs
Tiempos de CI respaldados: 6 de 6                                  (salida 0)
$ node scripts/ci-ocultos.mjs --indice
Ocultos revisados: ninguno · exentas: 003 (congelada antes de la regla y en la suite de regresión), 004 (…), 005 (…)   (salida 0)
$ node scripts/ci-ocultos.mjs --tipos
Ocultos revisados: ninguno · exentas: 003 (…), 004 (…), 005 (…)   (salida 0)
```

### CA-1 a CA-9

| CA | Evidencia | Resultado |
| --- | --- | --- |
| CA-1 | Pruebas `CA-1` de `scripts/test/ci-tiempos.test.mjs` (4) y `node scripts/ci-tiempos.mjs` → «Tiempos de CI respaldados: 6 de 6»; las dos medidas nuevas (`integracion-docker` 3,0 min, `aislamiento-e2e` 6,2 min) están en «Medidas de CI (T3)» arriba | Cumple |
| CA-2 | Pruebas `CA-2` (5) de `ci-tiempos.test.mjs` con flujos y medidas inventados en `os.tmpdir()`: rojo `packages/prueba: timeout 30 < 1,5 × 25,0 = 37,5` y verde en el límite | Cumple |
| CA-3 | Pruebas `CA-3` (14): fila sin medida, medida sin fila, job nuevo sin medida, `forzado` ausente, fila comentada y forma de YAML no reconocida (salida 2) | Cumple |
| CA-4 | Pruebas `CA-4` (15) con `jobs.json` inventado (200,0 de 240 min, 83 %): aviso, rojo con `--corrida` y salida en el resumen; en vivo, la «Verificación final» del PR #8 (abajo) | Cumple |
| CA-5 | Pruebas `CA-5` (3) de `ci-ocultos.test.mjs` con la 090 temporal: `090: EO-2 sin fila «EO-2 ↔ CA-…» en resultados.md` | Cumple |
| CA-6 | Pruebas `CA-6` (10): CA inexistente, EO sin archivo, fila sin «: sin contradicción», carpetas `_plantilla`, 003 y sin `EO-*` | Cumple |
| CA-7 | Pruebas `CA-7` (10): `090: EO-1 · 1 errores de tipos`, falta de `holdout/tsconfig.json`, y verde al corregir | Cumple |
| CA-8 | Pruebas `CA-8` (6): stdout y stderr de cada caso sin `CANARIO-028` ni texto de `tsc` ni `TS<código>` | Cumple |
| CA-9 | Pruebas `CA-9` (2) y las dos corridas `--indice` / `--tipos` de arriba contra el repositorio real: verde, «ninguno · exentas: 003, 004, 005» | Cumple |

### CA-10 (real, en GitHub)

Verificadas con `gh api` REST de solo lectura el 2026-12-22.

- **Tiempos en rojo**: https://github.com/brayanAndy1996/regalos/actions/runs/50932434674 (CI completo, `workflow_dispatch` sobre `prueba/028-timeout-sin-medida`, db con `timeout: 200`). Conclusión `failure`; el job «Detectar si hay cambios de código» (cambios) lo deja rojo con `##[error]packages/db: timeout 200 < 1,5 × 139,2 = 208,8` y `Tiempos de CI respaldados: 5 de 6`; «Verificación final» en rojo y los jobs pesados `skipped`. Cumple.
- **Ocultos en rojo**: https://github.com/brayanAndy1996/regalos/actions/runs/50932611717 (CI liviano, `push` sobre `prueba/028-oculto-sin-fila`). Conclusión `failure`; job «Rutas por rol» 157228513159: `Rutas por rol: 16 commit(s) revisados, 0 problema(s).` y a continuación `##[error]090: EO-2 sin fila «EO-2 ↔ CA-…» en resultados.md`; el rojo es de la guarda de ocultos y no de rutas. Cumple.
- **Verde con el cambio revertido**: la corrida 50932859982 del PR #8 (abajo) es la del código sin las ramas de prueba. Cumple.
- **Ramas desechables**: `prueba/028-timeout-sin-medida` y `prueba/028-oculto-sin-fila` siguen en `origin`: la sesión no puede borrarlas (el proxy da 403 a `gh api -X DELETE …/git/refs` y a `git push --delete`, H-65). Las borra el usuario.

**«Verificación final» del PR #8** (corrida 50932859982, `pull_request`, intento 2, conclusión `success`; job «Verificación final» 157303721740 en éxito). Duración de cada job contra su `timeout-minutes`:

| Job | Duración | Timeout | Uso |
| --- | --- | --- | --- |
| Mutantes · API | 31,0 min | 55 | 56 % |
| Mutantes · config | 2,8 min | 10 | 28 % |
| Aislamiento, E2E y escenarios ocultos | 5,5 min | 25 | 22 % |
| Mutantes · db | 108,0 min | 240 | 45 % |
| Mutantes · aplicación | 41,2 min | 75 | 55 % |
| Integración con Docker | 2,9 min | 25 | 12 % |

«Tiempos de CI respaldados: 6 de 6». Ningún job pasó del 80 %. Nota: db tardó 108 min en el runner (la medida de 005 decía ≈ 139); las medidas de `.github/medidas-ci.json` quedan como cota alta y no se cambiaron.

**Historia del PR #8 (primer intento de «Mutantes · API»)**: falló por H-64: `ronda2.adv2` ADV2-11 pasó de los 5 s por defecto bajo cobertura en un runner lento, dejó transacciones en vuelo y el `TRUNCATE` de la limpieza siguiente se cruzó con ellas (`40P01` en ADV2-12). Se corrigió con `03145a5` (holgura de tiempo en las rondas adversariales y espera de peticiones en vuelo) y el único reintento quedó en verde (la corrida de arriba). No fue un fallo de las guardas de 028.

### Prueba de API con Postgres propio (confirma el commit de robustez `03145a5`)

Comandos: `COMPOSE_PROJECT_NAME=regalos-t10-028 POSTGRES_PUERTO=55528 docker compose -f infra/compose.dev.yml up -d --wait postgres`; `ENTORNO=prueba` y las `DATABASE_URL*` a `localhost:55528/regalos` (migrador, app, cola y admin con las claves de desarrollo); `pnpm --filter @regalos/db run migrar` → `migraciones.aplicadas`; luego `pnpm --filter @regalos/api test:pg`. Al terminar, `docker compose -f infra/compose.dev.yml down -v` (contenedor, red y volumen quitados).

```text
Test Files  13 passed (13)
     Tests  388 passed (388)
  Duration  66.75s            (código 0, 1 min 9,8 s en total)
```

388 de 388, una sola corrida (no se buscó estabilidad estadística: la corrección de H-64 es de tiempos y la comprobación de fondo fue el reintento verde del PR).

### CA-11

- `grep -nE "H-35|H-49|H-50|H-54" docs/specs/HALLAZGOS.md`: las cuatro filas (líneas 41, 55, 56, 60) conservan el ajuste de la 004/005 (`95644f9` para H-35; `90008a6` para H-49, H-50 y H-54) y suman la guarda de 028: H-35 y H-49 → T5 `a7dec05` (`scripts/ci-tiempos.mjs`), H-54 → T5 `a7dec05` («Verificación final» compara la duración real con el timeout), H-50 → T6 `d3c4ab1` (`scripts/ci-ocultos.mjs`).
- Alcance 5 (documentación): `docs/03-arquitectura.md`, `docs/04-metodologia.md`, `docs/specs/_plantilla/tasks.md`, `.claude/agents/devops.md`, `.claude/agents/tester.md` y `docs/adr/0023-respaldo-mecanico-de-tiempos-ci-y-ocultos.md` nombran `ci-tiempos.mjs` / `ci-ocultos.mjs`.
- `pnpm test:hooks`, `pnpm lint` y `pnpm typecheck` en verde (resumen de arriba). Cumple.

Hallazgos de esta tarea: ninguno nuevo. Nada se dejó en disco dentro del repositorio (los logs están en el scratchpad de la sesión; `dockerd` se arrancó en la sesión y sigue corriendo).
