
## T11c · Prueba de 429 sin argon2 con hash real (tester)

- Cambio: `packages/aplicacion/test/acceso/intentos.pg.test.ts`, la prueba «el 429 no calcula argon2…» siembra a Ana con `hashReal(CONTRASENA)` (m=19456, t=2) y comprueba que la mediana del fallo supera 5 ms antes de comparar con la del 429.
- Comando (Postgres propio, `COMPOSE_PROJECT_NAME=regalos-t11c-005`, puerto 55432, migraciones aplicadas): `pnpm --filter @regalos/aplicacion test:pg`, 3 corridas seguidas.
- Salida: corrida 1, 2 y 3: `Test Files 9 passed (9)`, `Tests 179 passed (179)`. Sin flaky.
- `pnpm lint` en la raíz y `pnpm typecheck` en `packages/aplicacion`: en verde.

## T14c · Prueba inestable de CA-5 (tester)

- Causa: `s.token.replaceAll('-', '+')` en `packages/aplicacion/test/acceso/sesiones.pg.test.ts` no altera el token cuando no contiene `-` (≈ 52 % de los tokens de 32 bytes en base64url) y el candidato era el token válido.
- Cambio: ese candidato pasa a base64 estándar con relleno `=` (siempre distinto) y se agrega uno con el primer carácter cambiado. Revisados `apps/api/test/`, `tests/aislamiento/test/`, `holdout/` y `packages/db/test/`: el patrón no aparece en otro sitio (`alterar` cambia el último carácter; EO-5 filtra el carácter real; `toUpperCase`/`toLowerCase` sobre el token fallarían con probabilidad ≈ 1e-10, sin acción).
- Comando (Postgres propio, `COMPOSE_PROJECT_NAME=regalos-t14c-005`, puerto 55437, migraciones aplicadas, `down -v` al final): `pnpm vitest run --config vitest.pg.config.ts` en `packages/aplicacion`, 10 corridas seguidas.
- Salida: corridas 1 a 10: `Test Files 9 passed (9)`, `Tests 179 passed (179)`.
- `pnpm lint` y `pnpm typecheck` de la raíz: exit 0.
