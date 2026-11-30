# 004 · Plan

## Archivos (crear / modificar)

| Ruta | Rol | Qué |
| --- | --- | --- |
| `packages/db/package.json`, `vitest.config.ts`, `vitest.pg.config.ts`, `stryker.config.mjs` | backend | Scripts `test` (sin base), `test:pg`, `cobertura`, `mutantes`; Stryker sobre los 4 archivos de abajo, `concurrency: 1`, `break: 80` |
| `packages/db/src/{contexto,envoltorios,tablas,conexion,schema,index}.ts` | backend | Contrato de abajo; `tiendas` con `tablaGlobal`; pool privado con la URL de `esquemaDb` |
| `packages/db/src/migrar.ts` | backend | Tras Drizzle: pg-boss como `regalos_cola` y `migraciones/cola/*.sql` |
| `packages/db/migraciones/0001_roles.sql`, `0002_tiendas.sql`, `cola/0001_permisos.sql`, `meta/` | backend | Roles, `tiendas`, `publico.tiendas_activas`, permisos de cola (ADR 0019) |
| `packages/aplicacion/src/plataforma/eco.ts` (mueve `src/eco.ts`) | backend | `encolarEco(ctx, boss, entrada)` dentro de `enPlataforma` |
| `apps/api/src/eco.ts` (se borra), `apps/api/package.json` | backend | Sin script `eco` |
| `apps/worker/src/main.ts` | backend | pg-boss con `colaUrl` |
| `packages/config/src/esquemas.ts`, `index.ts` | devops | `esquemaDb`; `colaUrl` en worker y migraciones; `esquemaPruebasDb`; valores locales por usuario |
| `packages/config/semgrep/reglas/*.yaml`, `semgrep/ejemplos/**` | devops | Reglas nuevas de la spec con `violacion/` y `correcto/` |
| `packages/config/eslint-plugin-regalos/reglas/aislamiento-db.mjs`, `eslint-base.mjs` | devops | Constructor de `ContextoTienda` restringido; pruebas autorizadas para `enPlataforma` |
| `eslint.config.mjs` | devops | Borra el bloque de H-6 |
| `infra/postgres/usuarios.sh`, `infra/compose.dev.yml` | devops | Usuarios de ADR 0019; URL por servicio |
| `turbo.json`, `package.json`, `pnpm-lock.yaml` | devops | Tarea y script `test:pg` |
| `.github/workflows/ci-completo.yml` | devops | Postgres 18 en `aislamiento-e2e` y `mutantes` reales |
| `packages/db/test/arnes/**`, `test/migraciones/0001_notas_prueba.sql`, `test/*.pg.test.ts` | tester | Arnés y pruebas de envoltorios |
| `tests/aislamiento/**` | tester | Paquete, CO-09, catálogo, roles, cola |
| `packages/config/test/*.test.mjs`, `packages/config/src/*.test.ts` | tester | Reglas y esquemas nuevos |

## Contratos (tipos, endpoints, tablas)

Sin endpoints. Tipos en `packages/db/src` (no cruzan la red: no van a `packages/contracts`).

```ts
type ContextoTienda = { readonly tiendaId: string } & Marca<'tienda'>;
type ContextoPlataforma = { readonly origen: string } & Marca<'plataforma'>;
crearContextoTienda(tiendaId: unknown): ContextoTienda;      // UUID canónico en minúsculas o ErrorContexto
crearContextoPlataforma(origen: unknown): ContextoPlataforma; // /^[a-z][a-z-]{0,31}$/ o ErrorContexto
enTienda<T>(ctx: ContextoTienda, fn: (tx: Tx) => Promise<T>): Promise<T>;
enPlataforma<T>(ctx: ContextoPlataforma, fn: (tx: Tx) => Promise<T>): Promise<T>;
enPublico<T>(fn: (tx: Tx) => Promise<T>): Promise<T>;
tablaDeTienda(nombre, columnas, extra?); tablaGlobal(nombre, columnas, extra?);
class ErrorContexto, ContextoAlterado, TransaccionTerminada extends Error {}
```

- `@regalos/db` exporta lo anterior, `Tx`, `schema`, `dbParaBoss`, `cerrarDb` y `comprobarConexion`; no exporta `obtenerDb`, `obtenerPool` ni `urlBase`.
- `tablaDeTienda` agrega `tienda_id uuid not null` e índice que empieza por él; las políticas van en SQL a mano (ADR 0019).
- Variables: `DATABASE_URL` (app), `DATABASE_URL_COLA`, y para pruebas `DATABASE_URL_MIGRADOR` y `DATABASE_URL_ADMIN` (superusuario del contenedor, solo desarrollo y CI).

**Arnés** (`packages/db/test/arnes/`; `tests/aislamiento` lo importa por ruta relativa): exige las migraciones reales aplicadas (sin `tiendas`, falla con mensaje claro); aplica `notas_prueba` como migrador; siembra T1, T2 y una nota por tienda como admin; al final `TRUNCATE` como admin. Archivos de Vitest en serie.

## Decisiones y alternativas descartadas

Las del ADR 0019. Además:
- Pruebas de envoltorios en `packages/db/test` (las ve Stryker); `tests/aislamiento` usa solo la API pública. Descartado: correr Stryker sobre `tests/aislamiento` (el sandbox no copia fuera del paquete y `@regalos/db` resolvería a `dist`).
- `test:pg` separado de `test`: CI 1 sigue sin Postgres. Descartado: Postgres en CI 1 y pruebas que se omiten sin base (omisión silenciosa).
- Lista de globales sin RLS en la prueba del catálogo (`TABLAS_SIN_RLS = []`); `tiendas` es `tablaGlobal` pero con RLS.
- Semgrep de código excluye `envoltorios.ts` y rutas de prueba (los ataques necesitan escribir `SET ROLE`).

## Riesgos

- **Escalada dentro del envoltorio** (`SET ROLE app_plataforma`): semgrep, sin SQL de texto, comprobación antes del `COMMIT`, ataque explícito en la ronda adversarial.
- **`tx` que escapa** del envoltorio y cae en la conexión de otra tienda: cliente protegido que se cierra al terminar (`TransaccionTerminada`).
- **Entrada hostil** a `crearContextoTienda` y `crearContextoPlataforma`: solo `typeof === 'string'`, largo acotado antes de la regex, nunca `String(x)` ni `toString`; getters, Proxy y objetos con `toString` → `ErrorContexto`. Lo prueba la ronda adversarial.
- **Texto libre que llega a la salida**: el `message` de Drizzle trae la consulta y sus parámetros, y el `detail` de Postgres trae valores de filas. Se registra solo con el logger de 003 (tipo y código por `cause`); los mensajes propios no llevan ids ni nombres (CA-8).
- **Permisos de pg-boss**: el mínimo para `send` depende de pg-boss 12.40; lo fija CA-12; `UPDATE`/`DELETE` a `app_*` es hallazgo.
- **Volúmenes viejos** sin los usuarios: `pnpm dev:docker:limpiar` una vez.
- **Lockfile**: solo devops escribe `pnpm-lock.yaml`; se sube junto con los `package.json` de backend y tester.

## Mutation testing (local y CI 2)

- **Hoy el job `mutantes` es un placeholder con la guarda rota**: `ls stryker.config.* packages/*/stryker.config.*` sale con error porque la raíz no tiene config, así que imprime «omitido» aunque existe `packages/config/stryker.config.mjs`. El 97 % de 003 salió de la corrida local del tester (T13), no del CI. Hallazgo para `HALLAZGOS.md`.
- **Local**: `pnpm dev:docker` (o solo `postgres` y `migrador`), luego `pnpm --filter @regalos/db cobertura` y `pnpm --filter @regalos/db mutantes`.
- **CI 2** (T4): servicio `postgres:18`, `usuarios.sh`, migraciones reales; por cada paquete con `stryker.config.mjs` cuyo `src/` cambió contra la base, `cobertura` y `mutantes`; falla si hay config y no corrió. En 004 corren `@regalos/db` y `@regalos/config`.

## Checklist de la fábrica

- [x] ¿Toca datos de otra tienda? → es la spec: envoltorios, RLS forzada y `tests/aislamiento` (el 404 por HTTP, en 005)
- [ ] ¿Toca dinero? → no
- [ ] ¿Toca stock? → no
- [ ] ¿Envía WhatsApp o llama a Meta? → no
- [x] ¿Toca fechas u horas? → `creada_en timestamptz`; sin lógica de hora
- [x] ¿Toca datos personales? → nombres inventados; CA-8 sin nombres ni ids en logs
- [x] ¿Filtra, valida o serializa entrada de afuera? → constructores de contexto (Riesgos: entrada hostil)
- [x] ¿Toca secretos o variables de entorno? → URLs solo en `packages/config` con zod; contraseñas de desarrollo solo en `infra/`, sin literales que marque gitleaks
- [x] ¿Cambia la base? → solo agrega roles, tablas y vista (expandir); nada que el código anterior use se contrae
- [x] ¿Encola trabajos? → `dbParaBoss(tx)` dentro de `enPlataforma`; `prueba.eco` sigue idempotente
- [ ] ¿Sube o sirve archivos? → no
