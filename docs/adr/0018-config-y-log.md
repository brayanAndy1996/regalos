# ADR 0018 · Config de entorno y logger con lista de campos permitidos

- Estado: **aceptado** (spec 003 aprobada por el usuario, 2026-11-29)
- Fecha: 2026-11-29 · Spec: 003-config-y-logger · Enmienda: ADR 0016 (secretos y datos personales)

## Contexto

El ADR 0016 fijó que solo `packages/config` lee variables de entorno y que el logger único censura campos por nombre. Al redactar la spec 003 aparecieron tres problemas:

1. La censura por nombre deja pasar todo campo que nadie previó (`telefono`, `nota`, `cliente.direccion` anidado) y los mensajes de error, donde Postgres y Nest copian valores del usuario (`detail`, `message`). Un dato personal en un log no se nota hasta que ya salió (Ley 29733, RNF-08).
2. Panel y marketplace necesitan `API_URL_INTERNA`, pero §4 no les deja depender de `config`, que trae pino y variables de servidor.
3. Seis archivos de la spec 001 leen `process.env` y usan `console` bajo una exención de lint (H-6); `drizzle.config.ts` ya divergió del defecto de compose.

## Opciones

| Tema | Elegida | Descartadas |
| --- | --- | --- |
| Campos del log | Lista cerrada de campos permitidos, cada uno con su validación; lo demás se descarta y se cuenta | Lista cerrada más censura por nombre (dos mecanismos que mantener); solo censura por nombre (ADR 0016 original) |
| Errores en el log | Solo `tipo` y `codigo` | `message` filtrado por patrones (un patrón nunca cubre todo); `message` y pila solo en desarrollo (el código de desarrollo es el que llega a producción) |
| Formato | JSON de una línea siempre; `pino-pretty` en la terminal | Texto legible en desarrollo (dos formatos, dos comportamientos que probar) |
| Variable faltante | `ENTORNO` con defectos locales salvo en producción; fallo de arranque con solo nombres | Sin defectos (rompe RNF-10: arrancar sin `.env`); arrancar con defectos y avisar (producción con la base de desarrollo) |
| Clientes web | Subruta `@regalos/config/web`, validación en `next start` y en el build | Cada `next.config.ts` valida y pasa el valor (no se revalida al arrancar) |
| `drizzle.config.ts` | Importa la config | Sigue exento y se corrige a mano (vuelve a divergir) |

## Decisión

**Config**

- `packages/config` es el único que lee `process.env`. Esquemas zod por proceso (`esquemaApi`, `esquemaWorker`, `esquemaMigraciones`, `esquemaWeb`); la config resultante usa nombres en español y está congelada.
- `ENTORNO`: `desarrollo` (por defecto), `prueba`, `produccion`. Fuera de producción hay defectos locales que coinciden con `infra/compose.dev.yml`; en producción, toda variable sin defecto es obligatoria.
- Si la validación falla, el proceso emite una sola línea `config.invalida` con `variables` (nombres en orden alfabético) y sale con 1. Ningún valor, ni el `ZodError`, llega a la salida ni a la excepción.
- Los clientes web importan solo `@regalos/config/web` (sin pino ni esquemas de servidor); lo obliga ESLint. Validan en `instrumentation.ts` al arrancar `next start` y en `next.config.ts` al construir. Ninguna variable de servidor se expone como `NEXT_PUBLIC_*`.

**Log**

- Logger único sobre pino, servido por `@regalos/config`. Línea JSON con `nivel`, `hora` (UTC), `servicio`, `evento` y solo los campos permitidos: `*Id` (UUID), `duracionMs`, `codigoHttp`, `puerto`, `senal`, `contexto`, `variables`, `error`. Cada uno tiene su validación; lo que no cumple se descarta y suma a `descartados`.
- `evento` con forma `a.b_c` (`^[a-z_]+(\.[a-z_]+)*$`, sin dígitos para que no cuele un celular); si no la cumple sale `evento.invalido`. Ningún valor puede contener saltos de línea.
- Errores: `{ tipo, codigo }`. El `codigo` solo pasa si es SQLSTATE (`^[0-9A-Z]{5}$`) o código de Node (`^E[A-Z_]+$`); otro valor sale como `desconocido`. Nunca `message`, pila, `detail`, `cause` ni otras propiedades.
- Nest escribe por un adaptador del mismo logger (`nest.<nivel>` con `contexto`; descarta el mensaje). API y worker instalan handlers de `unhandledRejection` y `uncaughtException` que registran `proceso.error_no_controlado` y salen con 1.
- Un evento que necesite un campo nuevo lo agrega a la lista, con su validación y su prueba, en la spec que lo necesite y con revisión del arquitecto.

## Consecuencias

- Se gana: un dato personal solo llega al log si alguien agrega un campo a la lista, y eso pasa por spec y revisión.
- Se pierde: los mensajes de error y de Nest; para depurar quedan `tipo`, `codigo`, `evento` y los `*Id`. Reproducir un error exige ir a los datos con el identificador.
- §3 de `03-arquitectura.md` apunta a este ADR; §4 agrega `apps/panel, apps/marketplace → config/web`.
- El logger no tiene `new Date()` propio (regla `zona-horaria`): la hora la pone pino.
- `drizzle.config.ts` y `next.config.ts` dependen de `@regalos/config` construido (Turborepo `^build`).
- Logs del navegador, del repartidor y monitoreo externo quedan fuera; cuando lleguen, usan esta misma lista.
