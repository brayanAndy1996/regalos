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
- `cargarConfigWeb(fuente = process.env)` (congelada, `ErrorConfig`) y `validarConfigWebAlArrancar(servicio: 'panel' | 'marketplace', proceso = process)`: solo en runtime `nodejs`; si falla escribe en stderr una línea `{"nivel":"error","servicio","evento":"config.invalida","variables"}` (sin `hora`: el lint prohíbe `new Date()`) y sale con 1. Lanza si se evalúa con `window` definido.
- Uso: `instrumentation.ts` → `register()` llama a `validarConfigWebAlArrancar`; `page.tsx` (componente de servidor) y `next.config.ts` llaman a `cargarConfigWeb()`.

**Logger** (`@regalos/config`)

- `crearLogger({ servicio, destino?, hora? }): Logger` con `debug | info | warn | error(evento: string, campos?: Record<string, unknown>)`. `servicio`: `'api' | 'worker' | 'migraciones'`. Destino por defecto stdout síncrono (`pino.destination({ dest: 1, sync: true })`) para no perder la última línea antes de `exit`. Nivel mínimo `debug` en desarrollo e `info` en el resto.
- Línea: `nivel, hora, servicio, evento`, campos permitidos y `descartados` (solo si > 0). `hora` ISO UTC de `pino.stdTimeFunctions.isoTime` con la clave renombrada; las pruebas inyectan `hora`.
- Permitidos (`campos.ts`, cada uno con su validación; si no cumple, se descarta y cuenta): `*Id` (`^[a-z][A-Za-z0-9]*Id$`, valor UUID), `duracionMs` (entero ≥ 0), `codigoHttp` (entero 100–599), `puerto` (entero 1–65535), `senal` (`^SIG[A-Z0-9]+$`), `contexto` (`^[A-Za-z][A-Za-z0-9_]{0,63}$`), `variables` (arreglo de `^[A-Z][A-Z0-9_]*$`), `error` (pasa por `serializarError`). `nivel`, `hora`, `servicio` y `evento` en `campos` se descartan. `evento` fuera de `^[a-z_]+(\.[a-z_]+)*$` (sin dígitos) → `evento.invalido`.
- `serializarError(e: unknown): { tipo: string; codigo?: string }`: `tipo` = `constructor.name` si cumple `^[A-Z][A-Za-z0-9]{0,63}$`, si no `Error` (o `NoError` si no es `Error`); `codigo` = `code` si es texto y cumple `^[0-9A-Z]{5}$` (SQLSTATE) o `^E[A-Z_]+$` (Node); si hay `code` y no cumple, `"desconocido"`; sin `code`, se omite. Un `code` ausente, `null` o `undefined` omite el campo `codigo`; `"desconocido"` se emite solo cuando `code` existe pero no cumple los patrones. Nunca `message`, `stack`, `detail`, `cause` ni otras propiedades.
- `crearLoggerNest(log)`: objeto compatible por estructura con `LoggerService` (sin importar Nest): `log | error | warn | debug | verbose | fatal` emiten `nest.<metodo>` con `contexto` (último parámetro de texto válido) y `error` si algún parámetro es `Error`; el mensaje de Nest se descarta siempre. Se usa con `NestFactory.create(App, { logger, bufferLogs: true })`.
- `instalarManejadoresProceso(log, proceso = process)`: `unhandledRejection` y `uncaughtException` → `log.error('proceso.error_no_controlado', { error })` y `exit(1)`.

## Decisiones y alternativas descartadas

- Lista cerrada en vez de censura por nombre (P1, ADR 0018): la censura deja pasar todo campo que nadie previó. Descartado: `redact` de pino como mecanismo principal.
- Errores solo `tipo` y `codigo` (P2): `detail` de Postgres y `message` llevan valores del usuario. Descartado: filtrar por patrones.
- JSON siempre (P3); `pino-pretty` solo en la terminal.
- Adaptador de Nest y handlers en `packages/config`, no en `apps/api`: entran al mutation testing y el worker reusa los handlers.
- `@regalos/config/web` sin pino: el bundle de Next no arrastra el logger ni los esquemas de servidor (P6). Descartado: validar en cada `next.config.ts` (P6 B), porque `next start` no lo relee.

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
