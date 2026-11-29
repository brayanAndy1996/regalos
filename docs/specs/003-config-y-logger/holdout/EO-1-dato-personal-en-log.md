# EO-1 · Dato personal en un log

Riesgo 1 (el más dañino). Campo no permitido, anidado, dentro de `evento` o de un `*Id`. Datos inventados. Prueba: `EO-1-dato-personal-en-log.test.ts`.

- **Dado** un logger con destino y `hora` inyectados (`2026-11-29T15:00:00.000Z`) y los datos inventados `987654321`, `Jr. Inventado 123`, `Feliz día, mamá`.
- **Cuando** se registran: campos anidados (`cliente: { celular }`, `lineas: [{ dedicatoria }]`), claves que pino trata aparte (`msg`, `message`), claves reservadas dentro de `campos` (`nivel`, `hora`, `servicio`, `evento`, `descartados`), `*Id` con valores que no son UUID o que empiezan con un UUID seguido de datos, claves `id`/`ID`, eventos que contienen los datos, cada campo permitido con un valor que no cumple su validación, un `error` que no es `Error`, y objetos con propiedades heredadas, no enumerables, `toJSON` o `valueOf`.
- **Entonces** cada llamada emite una sola línea JSON; las claves son exactamente `nivel, hora, servicio, evento` más los permitidos válidos y `descartados`; `descartados` vale 6 (anidados), 5 (reservados), 9 (`*Id`) y 1 (cada campo inválido); los eventos con datos salen `evento.invalido`, también los que solo agregan dígitos con forma válida como `pedido.987654321` (P8: `evento` sin dígitos); `nivel`, `hora`, `servicio` y `evento` reales no se pisan; `error` de un objeto plano es `{ tipo: "NoError" }`; ningún fragmento `987654321`, `Inventado 123`, `Feliz d` aparece en la salida.

Correr (desde la raíz): `pnpm --filter @regalos/config exec vitest run --config ../../docs/specs/003-config-y-logger/holdout/vitest.config.mjs EO-1`. El `globalSetup` compila `@regalos/config` antes (los casos de proceso real importan `dist`).

Hoy (tras T1) falla por `no implementado`.
