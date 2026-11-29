# 001 · Montaje de la fábrica
Nivel: D · Estado: aprobada (2026-11-29) · Requerimientos: RNF-02, RNF-10, RNF-12, RNF-13 · ADR 0001–0016

## Objetivo

Dejar el repositorio listo para que los agentes desarrollen las specs del MVP: el sistema vacío levanta en Docker (en CI y en la PC del usuario), las reglas automáticas y los hooks de rol funcionan, y el CI de dos niveles está en verde.

## Alcance

1. Monorepo pnpm + Turborepo con la estructura de `03-arquitectura.md` §4, generado con los CLI oficiales (`create-next-app`, `nest new`, `drizzle-kit`) y versiones fijadas según §1.
2. `apps/api` (NestJS) con un endpoint `salud` definido en `packages/contracts` (zod + oRPC); `apps/panel` y `apps/marketplace` muestran una página que llama a `salud` con el cliente tipado; `apps/worker` arranca pg-boss y procesa un trabajo de prueba.
3. `packages/db` con Drizzle conectado a Postgres y una migración inicial vacía que corre con un comando.
4. Docker: `infra/compose.dev.yml` (postgres, api, worker, panel, marketplace) y Dockerfiles multietapa. Un solo comando levanta todo en la PC del usuario: `pnpm dev:docker`.
5. `README.md` con los pasos para Windows (WSL2), macOS y Linux.
6. Reglas automáticas de ADR 0016 y `04-metodologia.md`: cada una con un archivo de ejemplo que la viola y una prueba que confirma que el lint o semgrep falla.
7. `.claude/agents/` con los 7 roles, hooks `PreToolUse` que hacen cumplir las carpetas de cada rol, y `.claude/settings.json`.
8. CI de dos niveles en `.github/workflows/`.
9. `CLAUDE.md` corto, `docs/specs/_plantilla/` y los tableros `ESTADO.md`, `HALLAZGOS.md` y `METRICAS.md`.

## Fuera de alcance

- Cualquier funcionalidad de negocio: tiendas, catálogo, pedidos. El envoltorio de tienda con RLS se implementa en la spec de acceso (nivel A).
- Despliegue al VPS, dominio, Cloudflare R2 y respaldos: van en una spec posterior, cuando se contrate el VPS.
- App del repartidor (`apps/repartidor` queda como carpeta reservada con un README).

## Nivel de riesgo

1. Dinero o stock: no, no hay lógica de negocio.
2. Datos ajenos: no, no hay datos reales ni de tiendas.
3. Invisible: no; si algo falla, el sistema no levanta o el CI queda en rojo.
4. Combinaciones o concurrencia: no.
5. Costo externo o cliente real: no; Meta queda simulado y no hay credenciales.

Ningún sí → **D**: sin pruebas dedicadas de negocio; tipos, lint y que la app levante.

## Criterios de aceptación

- **CA-1**: Dado un clon limpio, cuando se ejecuta `pnpm install` y luego `pnpm dev:docker`, entonces en menos de 5 minutos `GET http://localhost:3000/api/salud` responde 200 con `{"estado":"ok","base":"ok"}`, y `http://localhost:3001` (panel) y `http://localhost:3002` (marketplace) muestran «Sistema en línea».
- **CA-2**: Dado que no existe ningún archivo `.env` con credenciales externas, cuando se levanta el sistema, entonces arranca igual y no sale ninguna petición a Meta (prueba en CI 1).
- **CA-3**: Dado el worker en marcha, cuando la API encola el trabajo `prueba.eco` dentro de una transacción, entonces el worker lo procesa una sola vez y queda registrado como completado.
- **CA-4**: Dado el contrato con solo `salud`, cuando una app llama a un procedimiento inexistente, entonces `tsc` falla (prueba con `@ts-expect-error`).
- **CA-5**: Para cada regla automática de ADR 0016 (dinero sin flotantes, base solo dentro del envoltorio, nunca desactivar RLS en migraciones, secretos con gitleaks, WhatsApp solo vía `enviarWhatsApp()`, stock solo vía el servicio de reservas, zona horaria), existe un ejemplo que la viola y el CI 1 falla con ese ejemplo y pasa sin él.
- **CA-6**: Cuando el rol `backend` intenta editar `apps/api/test/cualquiera.test.ts`, el hook lo bloquea; cuando `tester` intenta editar `apps/api/src/main.ts`, el hook lo bloquea; cuando cualquier rol distinto de `tester` intenta leer `docs/specs/*/holdout/`, el hook lo bloquea. Hay una prueba automatizada del hook para cada caso.
- **CA-7**: Al hacer push, CI 1 corre en 8 minutos o menos y queda en verde; en un PR a `main`, CI 2 queda en verde. Un push que solo cambia `docs/` no dispara el CI.
- **CA-8**: `CLAUDE.md` tiene 60 líneas o menos; los 7 agentes declaran su modelo en el frontmatter.
- **CA-9**: `README.md` permite al usuario levantar el sistema en su PC siguiendo solo esos pasos (verificado por el usuario).

## Casos de oro que aplican

Ninguno (sin lógica de negocio).

## Preguntas abiertas

- Ninguna.

## Decisiones del usuario

- 2026-11-29: el sistema debe poder probarse en la PC local del usuario (RNF-13).
- 2026-11-29: el usuario usa **Windows**; el README prioriza Windows con WSL2 y Docker Desktop.
