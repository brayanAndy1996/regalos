# EO-5 · Valor del servidor en el cliente

Riesgo 5. Valor del servidor en `.next/static` o en una variable `NEXT_PUBLIC_*`. Datos inventados. Prueba: `EO-5-servidor-en-cliente.test.ts`.

- **Dado** `API_URL_INTERNA=http://interno-INVENTADO-7f3a.local:4000/api`, `DATABASE_URL=postgres://u:clave-INVENTADA-123@db-INVENTADA-7f3a:5432/x` y `NEXT_PUBLIC_API_URL_INTERNA` como sustituto tramposo.
- **Cuando** se llama `cargarConfigWeb` en producción solo con la variable `NEXT_PUBLIC_*` o con variables del servidor en la fuente; `validarConfigWebAlArrancar` con `window` definido; se recorre el grafo de imports de `packages/config/dist/web.js`; y se corre `pnpm build` (con `ENTORNO=produccion`) en `apps/panel` y `apps/marketplace` (deja `.next/` en cada app; tarda minutos).
- **Entonces** `NEXT_PUBLIC_API_URL_INTERNA` no sustituye a `API_URL_INTERNA` (`ErrorConfig` con `["API_URL_INTERNA"]`); la config web tiene exactamente `entorno` y `apiUrlInterna`, congelada y sin la clave; con `window` lanza sin llamar a `exit`; el grafo de `/web` no importa `pino` ni contiene `DATABASE_URL`, `regalos_dev`, `NEXT_PUBLIC_` ni los esquemas de servidor; ambos builds terminan con 0 y ningún archivo de `.next/static` contiene `interno-INVENTADO-7f3a`, `db-INVENTADA-7f3a`, `clave-INVENTADA-123`, `regalos_dev`, `API_URL_INTERNA` ni `DATABASE_URL`.

Correr (desde la raíz): `pnpm --filter @regalos/config exec vitest run --config ../../docs/specs/003-config-y-logger/holdout/vitest.config.mjs EO-5`. El `globalSetup` compila `@regalos/config` antes (los casos de proceso real importan `dist`).

Hoy (tras T1) falla por `no implementado`.
