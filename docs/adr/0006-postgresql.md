# ADR 0006 · PostgreSQL como base de datos

- Estado: **aceptado** (decisión del usuario, 2026-11-29)
- Paso: 0.3

## Contexto

El núcleo del sistema es transaccional: stock que nunca queda negativo con ventas simultáneas, dinero, pedidos que abarcan varias tiendas y aislamiento entre tiendas.

## Opciones

| Opción | A favor | En contra |
| --- | --- | --- |
| **PostgreSQL** | Transacciones sólidas, seguridad por filas (RLS), restricciones `CHECK`, `SKIP LOCKED` para colas, muy conocido | Hay que operarlo (respaldos, actualizaciones) |
| MySQL / MariaDB | Popular | Sin RLS nativa |
| SQLite | Cero operación | Un solo escritor; sin roles ni RLS; poco apto para API + worker |

## Decisión

**PostgreSQL 18** en un contenedor con volumen propio. Un solo servidor y una sola base para el MVP.

## Consecuencias

- Habilita las decisiones de aislamiento (ADR 0008), colas (ADR 0012) y stock (ADR 0013).
- Las pruebas de integración, aislamiento y concurrencia corren contra un PostgreSQL real, nunca contra un sustituto en memoria.
- Identificadores UUID v7 generados por la base (`uuidv7()`): no son secuenciales ni enumerables.
- Respaldos y restauración en el ADR 0015.
