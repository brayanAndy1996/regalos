# 004 · Escenarios ocultos (pasados a regresión)

Escritos por el tester en T8 y corridos en T18 (ver `resultados.md`). Al cerrar la verificación pasaron a la suite
normal como regresión (metodología, «TDD, escenarios ocultos y contrato»): viven en
`tests/aislamiento/test/regresion/` (`pnpm --filter @regalos/tests-aislamiento test:pg`, con el Postgres de
`infra/compose.dev.yml` arriba y las migraciones aplicadas). Esta carpeta ya no contiene pruebas.

| Archivo en `regresion/` | Escenario |
| --- | --- |
| `01-t2-contra-t1.pg.test.ts` | T2 contra los datos de T1 (CO-09 ampliado) |
| `02-contexto-alterado.pg.test.ts` | Cambio de tienda o de rol dentro del envoltorio |
| `03-fuera-del-envoltorio.pg.test.ts` | Fuera del envoltorio: `tx` que escapa y conexiones crudas |
| `04-permisos-de-mas.pg.test.ts` | Permisos de más en el catálogo |
| `05-tabla-o-politica-que-escapa.pg.test.ts` | Tabla o política que escapa a semgrep y al catálogo |
| `06-tienda-id-invalido.pg.test.ts` | `app.tienda_id` ausente, vacío o inválido |
