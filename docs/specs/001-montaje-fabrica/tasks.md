# 001 · Tareas

| ID | Rol | Modelo · esfuerzo | Depende de | TDD | ADV | ∥ | Estado |
| --- | --- | --- | --- | --- | --- | --- | --- |
| T1 | devops | Sonnet · medium | — | — | — | — | pendiente |
| T2 | backend | Sonnet · medium | T1 | — | — | ∥ T3 | pendiente |
| T3 | frontend | Sonnet · medium | T1 | — | — | ∥ T2 | pendiente |
| T4 | devops | Sonnet · medium | T2, T3 | — | — | — | pendiente |
| T5 | devops | Sonnet · medium | T1 | — | — | ∥ T2, T3 | pendiente |
| T6 | devops | Sonnet · medium | T1 | — | — | ∥ T2, T3 | pendiente |
| T7 | devops | Sonnet · medium | T4, T5, T6 | — | — | — | pendiente |
| T8 | arquitecto | Opus · high | T1 | — | — | ∥ | pendiente |
| T9 | tester | Sonnet · medium | T7, T8 | — | — | — | pendiente |
| T10 | devops | Haiku · medium | T9 | — | — | — | pendiente |

Todas las tareas de devops usan Sonnet porque diseñan CI, Docker y hooks (regla de la metodología). Solo el cierre es mecánico y va con Haiku.

### T1 · Esqueleto del monorepo
Contexto: `docs/03-arquitectura.md` §1 (versiones) y §4 (carpetas); ADR 0001.
Hacer: pnpm + Turborepo con apps y paquetes generados por CLI, TypeScript estricto, `turbo gen` con la plantilla de módulo.
Hecho cuando: `pnpm install && pnpm build && pnpm typecheck` pasan.

### T2 · API, contrato, base y worker mínimos
Contexto: ADR 0007, 0009, 0010, 0012; spec CA-1, CA-3, CA-4.
Hacer: endpoint `salud` en `packages/contracts` e implementado en `apps/api`; Drizzle con migración inicial; pg-boss con el trabajo `prueba.eco`.
Hecho cuando: CA-3 y CA-4 se cumplen en local.

### T3 · Páginas mínimas de panel y marketplace
Contexto: ADR 0003, 0010; spec CA-1.
Hacer: una página en cada app que llama a `salud` con el cliente tipado y muestra «Sistema en línea»; panel con manifiesto PWA.
Hecho cuando: ambas apps compilan y muestran el estado.

### T4 · Docker y README
Contexto: ADR 0002, 0015; spec CA-1, CA-2, CA-9.
Hacer: Dockerfiles multietapa, `infra/compose.dev.yml`, `pnpm dev:docker`, `.env.example` sin secretos y README para Windows (WSL2), macOS y Linux.
Hecho cuando: CA-1 y CA-2 se cumplen desde un clon limpio.

### T5 · Reglas automáticas
Contexto: ADR 0016; `docs/04-metodologia.md` «Reglas automáticas»; spec CA-5.
Hacer: reglas de ESLint propias, semgrep y gitleaks, cada una con su ejemplo que la viola y su prueba.
Hecho cuando: CA-5 se cumple.

### T6 · Agentes y hooks de rol
Contexto: `docs/04-metodologia.md` «Roles y modelos», Anexo B y Reglas automáticas; tabla de carpetas por rol en `docs/03-arquitectura.md` §4; documentación vigente de hooks y subagentes de Claude Code.
Hacer: `.claude/agents/` (7 roles), hooks `PreToolUse` y `.claude/settings.json`, con pruebas automatizadas del hook.
Hecho cuando: CA-6 y la parte de agentes de CA-8 se cumplen.

### T7 · CI de dos niveles
Contexto: `docs/04-metodologia.md` «CI de dos niveles»; spec CA-7.
Hacer: `ci-liviano.yml` y `ci-completo.yml` con filtros de rutas y cancelación de corridas anteriores.
Hecho cuando: CA-7 se cumple en GitHub.

### T8 · CLAUDE.md, plantillas y tableros
Contexto: `docs/04-metodologia.md` Anexo A y «Eficiencia de tokens».
Hacer: `CLAUDE.md` de 60 líneas o menos, `docs/specs/_plantilla/`, `ESTADO.md`, `HALLAZGOS.md` y `METRICAS.md`.
Hecho cuando: la parte de `CLAUDE.md` de CA-8 se cumple.

### T9 · Verificación
Contexto: esta spec.
Hacer: comprobar cada criterio con evidencia en `resultados.md`.
Hecho cuando: CA-1 a CA-8 tienen evidencia; CA-9 queda para el usuario.

### T10 · Cierre
Contexto: `docs/04-metodologia.md` Anexo A (`cierre.md`, `METRICAS.md`).
Hacer: `cierre.md` con métricas, fila en `METRICAS.md` y PR a `main`.
Hecho cuando: el PR está abierto con el CI en verde.
