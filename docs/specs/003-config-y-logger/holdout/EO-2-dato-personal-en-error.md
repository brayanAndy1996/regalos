# EO-2 · Dato personal en un error

Riesgo 2. `message`, `detail` de Postgres, excepción que Nest o Node imprimen por su cuenta. Datos inventados. Prueba: `EO-2-dato-personal-en-error.test.ts`.

- **Dado** un `DatabaseError` imitado (`code: "23505"`, `detail` con el celular, `hint`, `where`, `cause` con la dedicatoria), errores con `name` o nombre de clase manipulados, valores lanzados que no son `Error`, `code` inválidos, un `AggregateError`, un `code` con getter que lanza, el adaptador de Nest y los manejadores de proceso.
- **Cuando** se registran con `log.error(..., { error })`, `serializarError`, `crearLoggerNest(log).<método>(...)` (incluido el patrón del `ExceptionsHandler`: mensaje, pila, `"ExceptionsHandler"`, y un mensaje solo con forma de contexto válido `Cliente987654321`), `instalarManejadoresProceso` con proceso falso, y en un **proceso real** (`node -e` sobre `dist`) un `throw` en un `setTimeout` y un `Promise.reject` con datos.
- **Entonces** `error` es exactamente `{ tipo: "DatabaseError", codigo: "23505" }` (o `{ tipo: "Error" }`, `{ tipo: "AggregateError" }`, `tipo: "NoError"`); un `code` que no es SQLSTATE (`^[0-9A-Z]{5}$`) ni de Node (`^E[A-Z_]+$`), incluido el celular `987654321` en texto o número, sale `codigo: "desconocido"` (P8), y sin `code` no hay `codigo`; `tipo` sale del constructor y nunca de `e.name`; no hay pila (`at archivo:línea`); el log no lanza con un getter que lanza; en Nest el contexto es `ExceptionsHandler`/`PedidosService`/`RouterExplorer` y el mensaje nunca se usa como contexto; los manejadores emiten `proceso.error_no_controlado` y llaman `exit(1)`; en el proceso real sale con 1, la última línea de stdout es `proceso.error_no_controlado` con `error.tipo` (`Error`, `TypeError`), stderr queda vacío (Node no imprimió nada por su cuenta) y ningún dato aparece.

Correr (desde la raíz): `pnpm --filter @regalos/config exec vitest run --config ../../docs/specs/003-config-y-logger/holdout/vitest.config.mjs EO-2`. El `globalSetup` compila `@regalos/config` antes (los casos de proceso real importan `dist`).

Hoy (tras T1) falla por `no implementado`.
