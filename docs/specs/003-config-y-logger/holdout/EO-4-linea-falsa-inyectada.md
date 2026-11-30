# EO-4 · Línea falsa inyectada

Riesgo 4. Saltos de línea o comillas que fabrican una línea de log falsa. Datos inventados. Prueba: `EO-4-linea-falsa-inyectada.test.ts`.

- **Dado** una línea falsa `{"nivel":"error",…,"evento":"pago.falso"}` y la marca `pago_falso`.
- **Cuando** se pegan con `\n`, `\r\n`, `\r`, `\u2028`, `\u2029`, `\u0000`, `\\n` literal, comillas o un salto final en `evento`, en `pedidoId`, `contexto`, `senal`, `variables`, en el nombre de clase o el `code` de un error, y en el mensaje o el contexto del adaptador de Nest.
- **Entonces** cada llamada hace exactamente una escritura, que termina en `\n` y no tiene otro `\n`, `\r`, `\u2028` ni `\u2029`; cada línea es JSON; el evento sale `evento.invalido`; cada campo así se descarta entero (`descartados: 1`, sin recortar ni escapar); `tipo` sale `Error` y un `code` así sale `codigo: "desconocido"` (P8); Nest conserva `contexto: "RouterExplorer"` solo cuando es válido; `pago.falso` y `pago_falso` no aparecen en la salida.

Correr (desde la raíz): `pnpm --filter @regalos/config exec vitest run --config ../../docs/specs/003-config-y-logger/holdout/vitest.config.mjs EO-4`. El `globalSetup` compila `@regalos/config` antes (los casos de proceso real importan `dist`).

Hoy (tras T1) falla por `no implementado`.
