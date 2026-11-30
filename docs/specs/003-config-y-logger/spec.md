# 003 · Config y logger
Nivel: A · Estado: aprobada (2026-11-29) · Requerimientos: RNF-08, RNF-10, RNF-12, RNF-13, H-6 · ADR: 0016 (enmendado), 0018

## Objetivo

Config validada con zod al arrancar (api, worker, panel, marketplace, migraciones) y logger estructurado con **lista de campos permitidos** que nunca emite datos personales ni secretos.

## Alcance

1. `packages/config`: esquemas de servidor y web, carga, defectos de desarrollo y fallo de arranque.
2. Logger (pino) con campos permitidos y errores seguros; adaptador del logger de Nest; `unhandledRejection` y `uncaughtException` en api y worker.
3. Migrar los seis archivos de H-6 (los dos `main.ts`, las dos `page.tsx`, `migrar.ts`, `drizzle.config.ts`) y sacarlos de las exenciones de `eslint.config.mjs`.
4. ADR 0018 y §3 y §4 de `03-arquitectura.md`.

## Fuera de alcance

- `eco.ts` y `conexion.ts`: siguen exentos hasta la 004.
- Logs del navegador y del repartidor; monitoreo externo; rotación de logs.
- Registro por petición en la API (el seguimiento lleva un token).
- Logs en `packages/aplicacion`.
- Variables de integraciones: las agrega cada spec. `.env` del VPS: 027.

## Nivel de riesgo

1. Dinero o stock: no.
2. Datos ajenos: sí · un campo o un error mal filtrado saca celular, dirección o dedicatoria a los logs.
3. Invisible: sí · nadie lee los logs hasta que el dato ya salió.
4. Combinaciones o concurrencia: no.
5. Costo externo o cliente real: no.

Resultado → **A**: TDD, ocultos, 1 ronda adversarial, mutation testing, revisión final.

## Criterios de aceptación

«Salida» = stdout y stderr del proceso. Datos inventados: celular `987654321`, dirección `Jr. Inventado 123`, dedicatoria `Feliz día, mamá`, clave `clave-INVENTADA-123`.

- **CA-1**: Con `ENTORNO=produccion` sin `DATABASE_URL`, api, worker y migraciones salen con 1 y la salida es una sola línea JSON con `evento: "config.invalida"` y `variables: ["DATABASE_URL"]`.
- **CA-2**: Con `DATABASE_URL=postgres://u:clave-INVENTADA-123@localhost:99999/x` y `PORT=abc`, la api sale con 1, `variables` es `["DATABASE_URL","PORT"]` (orden alfabético) y la salida no contiene `clave-INVENTADA-123`, `postgres://` ni `abc`.
- **CA-3**: Sin `.env` ni `ENTORNO` (= `desarrollo`): api en 3000, base `postgres://regalos:regalos_dev@localhost:5432/regalos`, API interna `http://localhost:3000/api`; `pnpm dev:docker` levanta los 5 servicios (RNF-10, RNF-13).
- **CA-4**: La config está congelada (`Object.isFrozen`); `PORT` es entero de 1 a 65535.
- **CA-5**: `log.info("pedido.creado", { pedidoId: <UUID>, celular, direccion, dedicatoria, duracionMs: 12 })` emite una línea JSON con exactamente las claves `nivel, hora, servicio, evento, pedidoId, duracionMs, descartados`, con `descartados: 3`, y sin los tres datos inventados.
- **CA-6**: Un `evento` fuera de `^[a-z_]+(\.[a-z_]+)*$` (sin dígitos) sale como `evento.invalido`: `pedido.987654321` → `evento.invalido`. Un `*Id` que no es UUID y todo objeto o arreglo (salvo `variables` y `error`) se descartan y suman a `descartados`. Ningún valor contiene `\n`.
- **CA-7**: `log.error("x", { error })` con un `Error` cuyo `message` contiene el celular y con `code: "23505"` emite `error: { tipo: "Error", codigo: "23505" }`, sin mensaje ni pila. El `codigo` solo pasa si cumple `^[0-9A-Z]{5}$` (SQLSTATE) o `^E[A-Z_]+$` (Node, p. ej. `ECONNRESET`); si no, sale `codigo: "desconocido"`: `code` `987654321` → `desconocido`.
- **CA-8**: Los logs de Nest salen por el logger como `nest.<nivel>` con `contexto`; un handler que lanza un error con el celular responde 500 y la salida no contiene `987654321`.
- **CA-9**: En api y worker, un `unhandledRejection` o `uncaughtException` emite una línea `proceso.error_no_controlado` con `error.tipo` y sale con 1.
- **CA-10**: El worker emite por el logger sus eventos actuales (`worker.listo`, `prueba.eco.procesado`, `worker.cerrando`, `worker.cerrado`, `boss.error`); las migraciones, `migraciones.aplicadas`.
- **CA-11**: Con `API_URL_INTERNA=no-es-url`, `next start` del panel y del marketplace sale con código ≠ 0, con `config.invalida` y sin `no-es-url` en la salida; `.next/static` no contiene el valor de `API_URL_INTERNA`.
- **CA-12**: Las exenciones de `eslint.config.mjs` quedan solo con `eco.ts` y `conexion.ts`; fuera de `packages/config`, `process.env` solo aparece en ellos y en `*.config.*` (exentos en `eslint-base.mjs`).
- **CA-13**: `pnpm lint`, `pnpm typecheck`, `pnpm test` y ocultos en verde; umbrales de la sección siguiente cumplidos.

## Casos de oro que aplican

Ninguno (los CO-xx son de dinero, stock y aislamiento).

## Escenarios ocultos y mutation testing

Ocultos (tester, `holdout/`, del más dañino al menos):
1. Dato personal en un log: campo no permitido, anidado, dentro de `evento` o de un `*Id`.
2. Dato personal en un error: `message`, `detail` de Postgres, excepción que Nest o Node imprimen por su cuenta.
3. Secreto impreso al fallar la validación: la clave de `DATABASE_URL` o el valor inválido en la salida o en la excepción.
4. Línea falsa inyectada con saltos de línea o comillas.
5. Valor del servidor en `.next/static` o en una variable `NEXT_PUBLIC_*`.

Mutation testing: `packages/config/src/` (esquemas, carga, logger, permitidos, errores), no las reglas de lint. Umbral: cobertura ≥ 90 % por archivo, mutantes muertos ≥ 80 %.

## Aclaraciones del arquitecto (T15, 2026-11-30)

Dentro de P6 y del ADR 0018; no cambian el alcance. El contrato detallado está en `plan.md`.

- **CA-11a** (H-19): con `window` definido en `globalThis`, cada punto de entrada de `@regalos/config/web` lanza `Error`: evaluar el módulo, llamar a `cargarConfigWeb()` y llamar a `validarConfigWebAlArrancar()`, también cuando `window` aparece después de importar el módulo y sin importar `NEXT_RUNTIME`. Al lanzar, la salida queda vacía, `exit` no se llama y el `message` no contiene el valor de `API_URL_INTERNA`.
- Los niveles del adaptador de Nest (`verbose` → `debug`, `fatal` → `error`) y las validaciones endurecidas en T12 (sin dígitos en claves, `contexto`, `variables` ni `tipo`; señales en lista cerrada; logger que nunca lanza; `codigo` buscado en la cadena de `cause`) quedan fijados en `plan.md` y en el ADR 0018.

## Riesgos conocidos

Lo que ninguna lista cerrada puede cerrar; se acepta y se revisa cuando una spec agregue campos:

- Un celular escrito con letras («nueve ocho siete…») pasa en `contexto` o en `evento`: la validación quita dígitos, no significado. Mitigación: `evento` y `contexto` los escribe el código, no el usuario; quien agregue un campo con texto de usuario lo trae a revisión (ADR 0018).
- Un `*Id` con forma de UUID puede contener dígitos de un dato personal (un UUID armado a mano con un celular dentro). Mitigación: los identificadores los genera la base; el logger no verifica el origen.
- CA-11 con `next start`: `next.config.ts` llama a `cargarConfigWeb()` y falla antes que `instrumentation.ts`, así que la salida es texto de Next con la pila de `ErrorConfig` (sin el valor) y no la línea JSON de `validarConfigWebAlArrancar`; ese camino solo lo prueban las pruebas unitarias. Si un cambio futuro mete un valor en `ErrorConfig` (`message`, `cause` o propiedades), Next lo imprimiría: por eso `ErrorConfig` no lleva valores ni `cause` (CA-2).

## Preguntas abiertas

Ninguna.

## Decisiones del usuario

- 2026-11-29 · P1 (A): lista cerrada de campos permitidos (`nivel`, `hora`, `servicio`, `evento`, `*Id` solo UUID, `duracionMs`, `codigoHttp`, `puerto`, `senal`, `contexto`, `variables`, `error`); el resto se descarta y se cuenta.
- 2026-11-29 · P2 (A): los errores se registran solo con `tipo` y `codigo`; nunca `message` ni pila.
- 2026-11-29 · P3 (A): siempre JSON de una línea, también en desarrollo; para leerlo, `pino-pretty` en la terminal.
- 2026-11-29 · P4 (A): `ENTORNO` (`desarrollo` por defecto, `prueba`, `produccion`); defectos locales salvo en producción; si falla, sale con 1 listando solo nombres de variables.
- 2026-11-29 · P5 (A): panel y marketplace validan al arrancar `next start` (`instrumentation.ts`); `next.config.ts` usa el mismo esquema en el build para los rewrites.
- 2026-11-29 · P6 (A): subruta `@regalos/config/web` sin pino ni variables de servidor; el lint prohíbe a los clientes la raíz `@regalos/config`.
- 2026-11-29 · P7 (A): `drizzle.config.ts` importa la config de `@regalos/config` (se acaba la divergencia de la clave por defecto).
- 2026-11-29 · P8 (A): `evento` sin dígitos y `codigo` solo SQLSTATE o código de Node, si no `desconocido` (CA-6, CA-7): cierra el hueco por el que un celular saldría en esos campos.
