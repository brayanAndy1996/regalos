# ADR 0001 · Monorepo con pnpm y Turborepo

- Estado: **aceptado** (decisión del usuario, 2026-11-29)
- Paso: 0.3 · formaliza `00-notas-planificacion.md`

## Contexto

El producto tiene varias aplicaciones (API, worker, panel, marketplace y, después del MVP, la app del repartidor) que comparten contratos, reglas de negocio y esquema de datos. Lo construye una fábrica de agentes donde cada rol solo puede escribir en ciertas carpetas.

## Opciones

| Opción | A favor | En contra |
| --- | --- | --- |
| **Monorepo pnpm + Turborepo** | Un solo PR cambia contrato, API y pantallas; límites de carpeta = límites de rol; caché y `--filter` por paquete | Configuración inicial de espacios de trabajo |
| Un repositorio por aplicación | Despliegues independientes | Contratos versionados y publicados entre repos; los agentes pierden contexto; más CI |
| Monorepo con Nx | Generadores y grafo más ricos | Más conceptos y configuración; menos necesario a esta escala |

## Decisión

Monorepo con **pnpm (workspaces) y Turborepo**: `apps/{api,worker,panel,marketplace,repartidor}`, `packages/{contracts,dominio,aplicacion,db,integraciones,ui,config}`, `tests/{e2e,e2e-movil,aislamiento}`, `infra/`, `docs/`, `.claude/`.

`packages/aplicacion` es el único agregado respecto de la propuesta original; se justifica en el ADR 0007 y se confirma en la puerta humana 2.

## Consecuencias

- Cada paquete tiene sus propios `lint`, `typecheck` y `test`; los agentes corren solo el paquete afectado (`pnpm --filter`).
- Las dependencias entre paquetes siguen una sola dirección (ver `03-arquitectura.md`, «Estructura de carpetas») y se comprueban con una regla de lint.
- Los hooks por rol se definen por ruta de carpeta.
- Versiones fijadas con `pnpm-lock.yaml`; actualizaciones solo en specs D.
