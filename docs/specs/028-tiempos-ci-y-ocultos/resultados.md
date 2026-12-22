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
