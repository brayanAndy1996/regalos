# ADR 0009 · Acceso a datos: Drizzle ORM

- Estado: **aceptado** (puerta humana 2, 2026-11-29)
- Fecha: 2026-11-29 · Paso: 0.3

## Contexto

El acceso a datos debe convivir con RLS (rol y variable de sesión por transacción, ADR 0008), con SQL preciso para el stock (ADR 0013) y con migraciones en SQL que semgrep pueda revisar. El stack tentativo decía Prisma.

## Opciones

| Criterio | Prisma | Drizzle | Kysely |
| --- | --- | --- | --- |
| Políticas RLS y roles en el esquema | No: se editan a mano en cada migración | Sí (`pgPolicy`, `pgRole`, `enableRLS`): la migración las incluye | No tiene esquema; todo a mano |
| Rol y variable por transacción | Posible con transacciones interactivas o extensiones del cliente | Directo: `db.transaction` + `set_config` | Directo |
| Stock: actualización condicional, `FOR UPDATE`, `SKIP LOCKED` | Parcial; lo fino va en SQL crudo sin tipos | Nativo y tipado | Nativo y tipado |
| Migraciones SQL revisables | Sí | Sí (`drizzle-kit generate`) | A mano o con otra herramienta |
| Tipos | Cliente generado (paso de generación) | Inferidos del esquema, sin generar | Inferidos; el esquema se genera desde la base |
| Popular y estable | La más conocida. Hoy la etiqueta `latest` de npm apunta a una versión candidata (8.0.0-rc) | Muy usada; versión 0.45, con la 1.0 aún en beta | Estable, menos usada |
| Encolar trabajos en la misma transacción (pg-boss) | Adaptador | Adaptador | Adaptador |

Versiones consultadas en npm el 2026-11-29.

## Decisión

**Drizzle ORM 0.45.x** (sin pasar a la 1.0 beta) con el driver `pg`. Vive solo en `packages/db` y se usa desde `packages/aplicacion` a través de los envoltorios.

Razón: es la única opción donde las políticas de aislamiento viven junto a la definición de cada tabla y salen solas en la migración, y donde el SQL de stock se escribe tipado.

## Consecuencias

- Las migraciones son archivos `.sql` en `packages/db/migraciones/`; nadie las edita después de fusionadas.
- `FORCE ROW LEVEL SECURITY` lo agrega el ayudante `tablaDeTienda()`; una prueba lo verifica tabla por tabla.
- Drizzle aún no llega a 1.0: se fija la versión y se sube solo en una spec D. El riesgo queda contenido en dos paquetes.
- Los esquemas zod de fila se derivan del esquema de Drizzle; los del contrato se escriben aparte (lo público no es igual a lo guardado).
- Cambio respecto del stack tentativo (Prisma): requiere aprobación en la puerta humana 2.
