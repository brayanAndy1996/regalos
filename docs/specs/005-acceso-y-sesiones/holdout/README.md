# 005 · Escenarios ocultos (pasados a regresión)

Escritos por el tester en T9 y corridos en T21 (ver `resultados.md`). Al cerrar la verificación pasaron a la suite
normal como regresión: viven en `tests/aislamiento/test/regresion-005/`
(`pnpm --filter @regalos/tests-aislamiento test:pg`, con el Postgres de `infra/compose.dev.yml` arriba, las
migraciones aplicadas y `apps/api` compilada). Esta carpeta ya no contiene pruebas; quedan los `.md` con la descripción.

| Descripción | Archivo en `regresion-005/` |
| --- | --- |
| `EO-1-sesion-que-sobrevive.md` | `eo-1-sesion-que-sobrevive.pg.test.ts` |
| `EO-2-escalada-de-privilegios.md` | `eo-2-escalada-de-privilegios.pg.test.ts` |
| `EO-3-otra-tienda-por-http.md` | `eo-3-otra-tienda-por-http.pg.test.ts` |
| `EO-4-enumeracion-y-fuerza-bruta.md` | `eo-4-enumeracion-y-fuerza-bruta.pg.test.ts` |
| `EO-5-tokens-y-enlaces.md` | `eo-5-tokens-y-enlaces.pg.test.ts` |
| `EO-6-cupo-celular-y-ultimo-administrador.md` | `eo-6-cupo-celular-y-ultimo-administrador.pg.test.ts` |

`comun.ts` (monta `apps/api/dist` con reloj simulado y siembra T1, T2 y los seis usuarios) está junto a ellos.
