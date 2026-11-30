# 003 · Escenarios ocultos

**Solo el tester lee y escribe esta carpeta.** Quien implementa nunca la ve. Del más dañino al menos:

1. `EO-1-dato-personal-en-log.md`
2. `EO-2-dato-personal-en-error.md`
3. `EO-3-secreto-al-validar.md`
4. `EO-4-linea-falsa-inyectada.md`
5. `EO-5-servidor-en-cliente.md`

Todos (desde la raíz): `pnpm --filter @regalos/config exec vitest run --config ../../docs/specs/003-config-y-logger/holdout/vitest.config.mjs`.
`preparar.mjs` compila `@regalos/config`; `ayuda.ts` tiene los datos inventados y el arnés (logger capturado, procesos con `/usr/bin/env`, sin leer `process.env`).
