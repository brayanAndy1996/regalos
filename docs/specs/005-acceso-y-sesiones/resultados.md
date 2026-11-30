
## T11c · Prueba de 429 sin argon2 con hash real (tester)

- Cambio: `packages/aplicacion/test/acceso/intentos.pg.test.ts`, la prueba «el 429 no calcula argon2…» siembra a Ana con `hashReal(CONTRASENA)` (m=19456, t=2) y comprueba que la mediana del fallo supera 5 ms antes de comparar con la del 429.
- Comando (Postgres propio, `COMPOSE_PROJECT_NAME=regalos-t11c-005`, puerto 55432, migraciones aplicadas): `pnpm --filter @regalos/aplicacion test:pg`, 3 corridas seguidas.
- Salida: corrida 1, 2 y 3: `Test Files 9 passed (9)`, `Tests 179 passed (179)`. Sin flaky.
- `pnpm lint` en la raíz y `pnpm typecheck` en `packages/aplicacion`: en verde.
