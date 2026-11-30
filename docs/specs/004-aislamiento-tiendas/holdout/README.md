# 004 · Escenarios ocultos

Solo los escribe, los lee y los corre el tester (T8, T18). Ninguna otra tarea los lista ni los lee.
Del más dañino al menos (spec, «Escenarios ocultos»), contra Postgres real con el arnés de `packages/db/test/arnes/`.

| Archivo | Escenario |
| --- | --- |
| `01-t2-contra-t1.oculto.test.ts` | T2 contra los datos de T1 (CO-09 ampliado) |
| `02-contexto-alterado.oculto.test.ts` | Cambio de tienda o de rol dentro del envoltorio |
| `03-fuera-del-envoltorio.oculto.test.ts` | Fuera del envoltorio: `tx` que escapa y conexiones crudas |
| `04-permisos-de-mas.oculto.test.ts` | Permisos de más en el catálogo |
| `05-tabla-o-politica-que-escapa.oculto.test.ts` | Tabla o política que escapa a semgrep y al catálogo |
| `06-tienda-id-invalido.oculto.test.ts` | `app.tienda_id` ausente, vacío o inválido |

Correr (desde la raíz, con el Postgres de `infra/compose.dev.yml` arriba y las migraciones aplicadas):

```sh
pnpm --filter @regalos/db exec vitest run --config ../../docs/specs/004-aislamiento-tiendas/holdout/vitest.config.ts
```

Sin Postgres fallan (no se omiten). Datos inventados del arnés: T1, T2 y una nota por tienda.
