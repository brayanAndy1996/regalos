# ADR 0018 · Config de entorno y logger con lista de campos permitidos

- Estado: **aceptado** (spec 003 aprobada por el usuario, 2026-11-29)
- Fecha: 2026-11-29 · Spec: 003-config-y-logger · Enmienda: ADR 0016 (secretos y datos personales)
- Aclaración 2026-11-30 (T15 de la 003, tras las rondas adversariales y la verificación): validaciones sin dígitos en todo texto libre, logger que nunca lanza, `codigo` buscado en la cadena de `cause`, niveles del adaptador de Nest y guarda de `window` en cada punto de entrada de `@regalos/config/web`. No cambia ninguna opción elegida; cierra lecturas ambiguas.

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
- `@regalos/config/web` lanza si hay `window` en `globalThis` en cada punto de entrada: al evaluar el módulo y al llamar a cualquiera de sus funciones, sin escribir nada ni salir del proceso. Una regla de seguridad se aplica en cada punto de entrada, no solo en el primero.

**Log**

- Logger único sobre pino, servido por `@regalos/config`. Línea JSON con `nivel`, `hora` (UTC), `servicio`, `evento` y solo los campos permitidos: `*Id` (UUID), `duracionMs`, `codigoHttp`, `puerto`, `senal`, `contexto`, `variables`, `error`. Cada uno tiene su validación; lo que no cumple se descarta y suma a `descartados`.
- `evento` con forma `a.b_c` (`^[a-z_]+(\.[a-z_]+)*$`, sin dígitos para que no cuele un celular); si no la cumple sale `evento.invalido`. Ningún valor puede contener saltos de línea.
- Ningún texto libre que llegue a la salida admite dígitos (nombres de clave `*Id`, `contexto`, `variables`, `error.tipo`); `senal` es una lista cerrada. El único valor con dígitos que pasa es el UUID de un `*Id` y los códigos de `codigo`.
- El logger nunca lanza: ante un getter, un Proxy, una subclase de `Array` o un `length` enorme, el campo se descarta y se cuenta. Si lanzara, Node imprimiría la excepción cruda con el dato.
- Errores: `{ tipo, codigo }`. El `codigo` solo pasa si es SQLSTATE (`^[0-9A-Z]{5}$`) o código de Node (`^E[A-Z_]+$`); otro valor sale como `desconocido`. Se busca en el error y en su cadena de `cause` (a lo más 5, sin ciclos), porque Drizzle envuelve el error de pg y sin eso el SQLSTATE nunca llega al log. Nunca se emiten `message`, pila, `detail`, `cause` ni otras propiedades.
- Nest escribe por un adaptador del mismo logger (`nest.<metodo>` con `contexto` tomado solo del último parámetro; descarta el mensaje). Niveles: `log` → `info`, `verbose` → `debug`, `fatal` → `error`, el resto con su nombre; el evento conserva el método. API y worker instalan handlers de `unhandledRejection` y `uncaughtException` que registran `proceso.error_no_controlado` y salen con 1.
- Un evento que necesite un campo nuevo lo agrega a la lista, con su validación y su prueba, en la spec que lo necesite y con revisión del arquitecto.

## Consecuencias

- Se gana: un dato personal solo llega al log si alguien agrega un campo a la lista, y eso pasa por spec y revisión.
- No se cierra: un dato escrito con letras en `evento` o `contexto`, o metido en un UUID armado a mano. Lo cubre que esos textos los escribe el código y que todo campo nuevo pasa por revisión (riesgos conocidos de la spec 003).
- Se pierde: los mensajes de error y de Nest; para depurar quedan `tipo`, `codigo`, `evento` y los `*Id`. Reproducir un error exige ir a los datos con el identificador.
- §3 de `03-arquitectura.md` apunta a este ADR; §4 agrega `apps/panel, apps/marketplace → config/web`.
- El logger no tiene `new Date()` propio (regla `zona-horaria`): la hora la pone pino.
- `drizzle.config.ts` y `next.config.ts` dependen de `@regalos/config` construido (Turborepo `^build`).
- Logs del navegador, del repartidor y monitoreo externo quedan fuera; cuando lleguen, usan esta misma lista.
