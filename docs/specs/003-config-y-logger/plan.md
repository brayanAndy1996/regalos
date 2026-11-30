# 003 · Plan

## Archivos (crear / modificar)

| Ruta | Rol | Qué |
| --- | --- | --- |
| `packages/config/package.json`, `vitest.config.ts`, `stryker.config.mjs` | devops | Export `./web`; `pino`; scripts `cobertura` y `mutantes` |
| `packages/config/src/index.ts` | devops | Reexporta config de servidor y logger |
| `packages/config/src/entorno.ts`, `esquemas.ts`, `cargar.ts` | devops | `ENTORNO`, esquemas de servidor, carga y fallo de arranque |
| `packages/config/src/web.ts` | devops | Subruta `@regalos/config/web` |
| `packages/config/src/log/campos.ts`, `errores.ts`, `logger.ts`, `nest.ts`, `proceso.ts` | devops | Lista de permitidos, serialización de errores, logger, adaptador de Nest, handlers de proceso |
| `packages/config/eslint-base.mjs`, `eslint.config.mjs`, `pnpm-lock.yaml` | devops | Clientes solo `@regalos/config/web`; exenciones solo `eco.ts` y `conexion.ts` |
| `apps/api/src/main.ts`, `apps/worker/src/main.ts`, `packages/db/src/migrar.ts`, `packages/db/drizzle.config.ts` | backend | Usan config y logger |
| `apps/{panel,marketplace}/src/instrumentation.ts` (nuevo), `src/app/page.tsx`, `next.config.ts`, `package.json` | frontend | Usan `@regalos/config/web` |
| `docs/adr/0018-config-y-log.md`, `0016` (enmienda), `03-arquitectura.md` §3 y §4 | arquitecto | Hecho en el paso 3 |

## Contratos

Viven en `packages/config/src` (no cruzan la red). Campos en español; variables de entorno con su nombre actual.

**Config de servidor** (`@regalos/config`)

- `type Entorno = 'desarrollo' | 'prueba' | 'produccion'`; `ENTORNO` ausente = `desarrollo`; otro valor es inválido.
- `esquemaApi` → `{ entorno, baseDatosUrl, puerto }`; `esquemaWorker` y `esquemaMigraciones` → `{ entorno, baseDatosUrl }`.
- `DATABASE_URL`: URL `postgres:` o `postgresql:` con puerto válido; defecto fuera de producción `postgres://regalos:regalos_dev@localhost:5432/regalos`. `PORT`: entero 1–65535, defecto 3000 en todo entorno.
- `cargarConfig(esquema, fuente = process.env): Readonly<Config>` congelada (`Object.freeze`). Si falla lanza `ErrorConfig` con `variables: string[]` (nombres, orden alfabético, sin repetir); su `message` es `config.invalida: <nombres>` y no lleva `cause` ni el `ZodError`.
- `cargarConfigOSalir(esquema, log, proceso = process)`: ante `ErrorConfig` emite `log.error('config.invalida', { variables })` y `proceso.exit(1)`. Ningún valor de entrada llega a la salida.

**Config web** (`@regalos/config/web`): sin pino ni esquemas de servidor.

- `esquemaWeb` → `{ entorno, apiUrlInterna }`; `API_URL_INTERNA` URL http(s), defecto fuera de producción `http://localhost:3000/api`. Ninguna clave `NEXT_PUBLIC_*`.
- `cargarConfigWeb(fuente = process.env)` (congelada, `ErrorConfig`) y `validarConfigWebAlArrancar(servicio: 'panel' | 'marketplace', proceso = process)`: solo en runtime `nodejs`; si falla escribe en stderr una línea `{"nivel":"error","servicio","evento":"config.invalida","variables"}` (sin `hora`: el lint prohíbe `new Date()`) y sale con 1.
- Guarda de navegador (aclarada en T15, H-19): con `window` en `globalThis` lanza `Error` en **cada punto de entrada**: al evaluar el módulo, y como primera instrucción de `cargarConfigWeb` y de `validarConfigWebAlArrancar` (antes de mirar `NEXT_RUNTIME` y de leer `process.env`). Al lanzar no escribe en stdout ni stderr, no llama a `exit` y el `message` no lleva valores de variables.
- Uso: `instrumentation.ts` → `register()` llama a `validarConfigWebAlArrancar`; `page.tsx` (componente de servidor) y `next.config.ts` llaman a `cargarConfigWeb()`.

**Logger** (`@regalos/config`)

- `crearLogger({ servicio, destino?, hora? }): Logger` con `debug | info | warn | error(evento: string, campos?: Record<string, unknown>)`. `servicio`: `'api' | 'worker' | 'migraciones'`. Destino por defecto stdout síncrono (`pino.destination({ dest: 1, sync: true })`) para no perder la última línea antes de `exit`. Nivel mínimo `debug` en desarrollo e `info` en el resto.
- Línea: `nivel, hora, servicio, evento`, campos permitidos y `descartados` (solo si > 0). `hora` ISO UTC de `pino.stdTimeFunctions.isoTime` con la clave renombrada; las pruebas inyectan `hora`.
- Permitidos (`campos.ts`, cada uno con su validación; si no cumple, se descarta y cuenta). Ningún texto libre admite dígitos salvo el UUID (T12, A-1, A-4, B-1): `*Id` (clave `^[a-z][A-Za-z]*Id$`, valor UUID), `duracionMs` (entero ≥ 0), `codigoHttp` (entero 100–599), `puerto` (entero 1–65535), `senal` (lista cerrada: `SIGTERM`, `SIGINT`, `SIGHUP`, `SIGQUIT`, `SIGUSR1`, `SIGUSR2`), `contexto` (`^[A-Za-z][A-Za-z_]{0,63}$`), `variables` (arreglo de `^[A-Z][A-Z_]*$`, a lo más 50, copia plana de índices propios con valor), `error` (pasa por `serializarError`). `nivel`, `hora`, `servicio` y `evento` en `campos` se descartan. `evento` fuera de `^[a-z_]+(\.[a-z_]+)*$` (sin dígitos) → `evento.invalido`.
- Entrada hostil (T12, A-2, B-2, B-3): el logger, `filtrarCampos`, `serializarError` y el adaptador de Nest **nunca lanzan**; un getter, un Proxy, una subclase de `Array` (`Symbol.species`, `toJSON`, `every` propios) o un `length` enorme cuentan como descartados. Solo se leen claves propias enumerables.
- `serializarError(e: unknown): { tipo: string; codigo?: string }`: `tipo` = `constructor.name` si cumple `^[A-Z][A-Za-z]{0,63}$`, si no `Error` (o `NoError` si no es `Error`); `codigo` = el primer `code` que sea texto y cumpla `^[0-9A-Z]{5}$` (SQLSTATE) o `^E[A-Z_]+$` (Node), buscado en el error y en su cadena de `cause` (a lo más 5 errores, sin ciclos; A-3: Drizzle envuelve el error de pg); si algún `code` existe y ninguno cumple, `"desconocido"`; sin `code` en la cadena, se omite. Un `code` `null` o `undefined` cuenta como ausente. `cause` se recorre solo para buscar `code`: nunca se emiten `message`, `stack`, `detail`, `cause` ni otras propiedades.
- `crearLoggerNest(log)`: objeto compatible por estructura con `LoggerService` (sin importar Nest). Cada método emite `nest.<metodo>` con `contexto` (solo el **último** parámetro, si es contexto válido; nunca uno anterior, B-4) y `error` si algún parámetro es `Error`; el mensaje de Nest se descarta siempre. Niveles fijados en T15 (el `Logger` solo tiene cuatro): `log` → `info`, `error` → `error`, `warn` → `warn`, `debug` → `debug`, `verbose` → `debug`, `fatal` → `error`. El nombre del evento conserva el método (`nest.verbose`, `nest.fatal`), así que la distinción no se pierde. Se usa con `NestFactory.create(App, { logger, bufferLogs: true })`.
- `instalarManejadoresProceso(log, proceso = process)`: `unhandledRejection` y `uncaughtException` → `log.error('proceso.error_no_controlado', { error })` y `exit(1)`.

## Decisiones y alternativas descartadas

- Lista cerrada en vez de censura por nombre (P1, ADR 0018): la censura deja pasar todo campo que nadie previó. Descartado: `redact` de pino como mecanismo principal.
- Errores solo `tipo` y `codigo` (P2): `detail` de Postgres y `message` llevan valores del usuario. Descartado: filtrar por patrones.
- JSON siempre (P3); `pino-pretty` solo en la terminal.
- Adaptador de Nest y handlers en `packages/config`, no en `apps/api`: entran al mutation testing y el worker reusa los handlers.
- `@regalos/config/web` sin pino: el bundle de Next no arrastra el logger ni los esquemas de servidor (P6). Descartado: validar en cada `next.config.ts` (P6 B), porque `next start` no lo relee.
- Guarda de `window` en cada función además del módulo (T15, H-19): un bundle puede evaluar el módulo en el servidor y llamar a la función después en otro contexto. Descartado: solo al evaluar el módulo (cierra un punto de entrada y deja el otro).
- Latido del worker (T15): se quita el `setInterval` de `apps/worker/src/main.ts`. Lo puso backend solo para que el fixture de pg-boss simulado no terminara; el pg-boss real debe mantener vivo el proceso con su pool y su sondeo (se comprueba en T20). El código de producción no se acomoda a una prueba: el fixture `boss-simulado.mjs` debe imitar al real y mantener un temporizador abierto entre `start` y `stop`. Descartado: dejarlo (código muerto que oculta si un día pg-boss deja de mantener vivo el proceso). Si al verificar con Postgres real el worker sale solo, el latido vuelve con un comentario que diga ese motivo.

## Riesgos

- Que `next start` no salga con código ≠ 0 si `register()` lanza: por eso `validarConfigWebAlArrancar` llama a `exit(1)` y CA-11 lo prueba con el proceso real.
- `drizzle.config.ts` y `next.config.ts` cargan `@regalos/config` desde `dist`: exige `build` previo (Turborepo `^build`).
- pino asíncrono perdería la línea de `config.invalida` o de `proceso.error_no_controlado`: destino síncrono.
- Que algún paquete de Nest o Node imprima por `console` sin pasar por el logger: lo prueban CA-8, CA-9 y los ocultos.

## Checklist de la fábrica

- [ ] ¿Toca datos de otra tienda? → no
- [ ] ¿Toca dinero? → no
- [ ] ¿Toca stock? → no
- [ ] ¿Envía WhatsApp o llama a Meta? → no
- [x] ¿Toca fechas u horas? → `hora` en UTC por pino; sin `new Date()` propio
- [x] ¿Toca datos personales? → Ley 29733: lista de campos permitidos y errores sin mensaje; datos inventados en pruebas
- [x] ¿Toca secretos o variables de entorno? → solo en `packages/config`, validadas con zod; nada en `NEXT_PUBLIC_*`
- [ ] ¿Cambia la base? → no
- [ ] ¿Encola trabajos? → no
- [ ] ¿Sube o sirve archivos? → no
