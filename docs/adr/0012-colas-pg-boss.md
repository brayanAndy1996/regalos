# ADR 0012 · Colas de trabajos: pg-boss sobre PostgreSQL

- Estado: **aceptado** (puerta humana 2, 2026-11-29)
- Fecha: 2026-11-29 · Paso: 0.3

## Contexto

Trabajos del MVP: vencer reservas (CO-08), avisar a la tienda de un pedido nuevo, liquidación semanal, miniaturas de fotos. Después del MVP: webhooks de Meta, envíos de WhatsApp y sincronización de catálogos. El volumen es de decenas o cientos de trabajos al día. El stack tentativo decía BullMQ + Redis.

## Opciones

| Criterio | BullMQ + Redis | pg-boss (cola en Postgres) |
| --- | --- | --- |
| Servicios que operar | Uno más: Redis con persistencia, respaldo y monitoreo | Ninguno nuevo |
| Encolar junto con el cambio de negocio | No: Postgres y Redis no comparten transacción. Si el proceso muere entre «guardar pedido» y «encolar», el trabajo se pierde (o hay que construir una tabla intermedia) | **Sí**: el trabajo se inserta en la misma transacción que el pedido. O quedan ambos o ninguno |
| Reintentos, espera creciente, cola de fallidos | Sí | Sí |
| Tareas programadas y trabajos diferidos | Sí | Sí (cron, `startAfter`) |
| No duplicar trabajos (webhooks repetidos) | Sí (identificador de trabajo) | Sí (claves únicas) |
| Rendimiento | Miles por segundo | Cientos por segundo: sobra |
| Respaldo | Aparte | Va dentro del respaldo de la base |
| Popularidad | Mayor; módulo oficial de Nest | Menor; API pequeña (12.x, activa) |
| RAM | ~30–50 MB | 0 |

## Decisión

**pg-boss 12.x** en la misma base, en su propio esquema (`pgboss`). Se usa a través de un envoltorio tipado en `packages/db/colas`: `encolar(tx, trabajo, datos)` valida los datos con un esquema zod y exige la transacción en curso.

Razón: un contenedor menos y, sobre todo, se elimina por diseño el ataque «el proceso muere entre reservar y encolar».

## Consecuencias

- Sale Redis del `docker compose`. Cambio respecto del stack tentativo: requiere aprobación.
- Todos los manejadores deben ser **idempotentes**: pg-boss entrega «al menos una vez».
- El worker corre los manejadores dentro de `enPlataforma` o `enTienda`, como cualquier otro código.
- Si un día se necesitan miles de trabajos por segundo, se cambia el adaptador detrás de `encolar()`; los casos de uso no cambian.
- Requiere Node ≥ 22.12 (se usará Node 26 LTS).
- **Nota de implementación (spec 001, H-4)**: para encolar dentro de la transacción, `packages/db/src/adaptador-boss.ts` usa `tx.session.client`, un campo interno de Drizzle 0.45. Al actualizar Drizzle, revisar este adaptador primero; la prueba de CA-3 lo detecta si se rompe.
