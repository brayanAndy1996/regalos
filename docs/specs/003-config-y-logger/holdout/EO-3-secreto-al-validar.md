# EO-3 · Secreto impreso al fallar la validación

Riesgo 3. La clave de `DATABASE_URL` o el valor inválido en la salida o en la excepción. Datos inventados. Prueba: `EO-3-secreto-al-validar.test.ts`.

- **Dado** la clave `clave-INVENTADA-123` dentro de URLs inválidas (`mysql://`, host con espacio, puerto `0`, la clave sola, `ENTORNO` con la clave) y `PORT=puerto-INVENTADO-77`; para web, `API_URL_INTERNA` `ftp://u:clave…@interno/api`, `javascript:clave…` o la clave sola.
- **Cuando** se llama `cargarConfig` con `esquemaApi`, `esquemaWorker` y `esquemaMigraciones`, `cargarConfigWeb`, `cargarConfigOSalir` en un proceso real con log y proceso falsos, `cargarConfigOSalir` con el logger real en un proceso real (`ENTORNO=produccion`, `DATABASE_URL=postgres://u:clave…@localhost:99999/x`), y `validarConfigWebAlArrancar('marketplace')` en un proceso real con `NEXT_RUNTIME=nodejs`.
- **Entonces** se lanza `ErrorConfig` con `variables` en orden alfabético (`["DATABASE_URL","PORT"]`, `["DATABASE_URL"]`, `["ENTORNO"]`, `["API_URL_INTERNA"]`), sin `cause` propia; ni `String(e)`, ni `util.inspect(e, { showHidden, getters })`, ni `JSON.stringify(e)`, ni `message`, ni `stack`, ni ninguna propiedad propia contienen `INVENTAD`, `postgres://`, `mysql://`, `ftp://`, `javascript:`, `local host` ni `@localhost`; `cargarConfigOSalir` hace una sola llamada `error("config.invalida", { variables: ["DATABASE_URL"] })` y `exit(1)`; el proceso real del servidor sale con 1 y su salida es una sola línea JSON `config.invalida`; el web escribe solo en stderr exactamente `{"nivel":"error","servicio":"marketplace","evento":"config.invalida","variables":["API_URL_INTERNA"]}` y sale con 1.

Correr (desde la raíz): `pnpm --filter @regalos/config exec vitest run --config ../../docs/specs/003-config-y-logger/holdout/vitest.config.mjs EO-3`. El `globalSetup` compila `@regalos/config` antes (los casos de proceso real importan `dist`).

Hoy (tras T1) falla por `no implementado`.
