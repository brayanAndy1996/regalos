# 005 · Revisión final del arquitecto (T22, paso 9)

Rama `claude/cool-einstein-1mqglr` en `89b5b2a`, contra `origin/main`. Leídos: `spec.md`, `plan.md`, ADR 0020 y 0021, `resultados.md` y el código de producción del diff (`0003_acceso.sql`, `packages/db/src/{acceso,contexto,envoltorios,index}.ts`, `packages/aplicacion/src/acceso/*`, `apps/api/src/**`, `packages/contracts/src/**`, `packages/config/src/{esquemas,log/campos}.ts`, la regla `aislamiento-db`, `ci-completo.yml`, `scripts/ci-mutantes.sh`, los cuatro `stryker.config.mjs`). No se leyó `holdout/`.

## Veredicto

**Cambios pedidos.** El diseño cumple el plan y los ADR, pero quedan dos interbloqueos que dan 500 (H-51) y un paquete fuera de la matriz de mutantes de CI 2 (H-52). Tareas nuevas: T22a a T22d en `tasks.md`. No hay preguntas de negocio.

## Conforme al plan y a los ADR

- **Permisos por columna** (`0003_acceso.sql` frente a ADR 0020): iguales a la tabla del ADR. `usuarios`: `INSERT` de 6 columnas y `UPDATE (estado, hash_contrasena, actualizado_en)`. `sesiones`: `UPDATE (ultimo_uso_en, vence_inactividad_en)`, `vence_en` fuera. `enlaces_acceso`: sin `UPDATE`. `tiendas`: `SELECT (id, estado)`. `app_tienda`/`app_plataforma`: `SELECT (id, tienda_id, rol, nombre, estado)`. `app_publico`: nada. Membresía `WITH INHERIT FALSE`; `SET TRUE` es el valor por defecto desde PG 16.
- **Políticas**: las cuatro tablas con `ENABLE` y `FORCE`. Las globales tienen `USING` y `WITH CHECK` en `app.ambito = 'acceso'`. `intentos_ingreso` y `tiendas` solo tienen alcance global. En `usuarios`, el alcance de tienda lee la tienda y escribe solo `rol = 'vendedor'`. `sesiones` y `enlaces_acceso` usan `EXISTS` sobre el vendedor de la tienda.
- **Envoltorio**: `enAcceso` repite los pasos de ADR 0019 con `TIENDA_NULA` en el global. Hay dos ámbitos nuevos en la lista cerrada. `WeakSet` rechaza contextos forjados. El lint limita `enAcceso` y sus constructores a `aplicacion/src/acceso`, `db` y las pruebas.
- **Guard**: es `APP_GUARD` global. Si una ruta no declara su acceso, la API no arranca y nombra la ruta (`verificarAccesoDeLasRutas`). En ejecución, una ruta sin declaración da 403. El orden es: `Origin` → sesión → rol → contexto. Es el único constructor de `ContextoTienda` y `ContextoPlataforma`: un rol de plataforma nunca recibe `ContextoTienda`.
- **Cookie**: `__Host-sesion` con `HttpOnly; Secure; SameSite=Lax; Path=/`, sin `Domain`. `Max-Age` dura hasta `vence_en` y no se alarga al usarla. Todo 401 del guard la borra. Dos cookies con el nombre o una cabecera de más de 8 KB dan 401.
- **Proxy e IP**: `trust proxy` es `API_PROXY_CONFIABLE` o `false`. `PANEL_URL` exige un origen sin ruta. La lista de proxies se valida como IP o CIDR.
- **Intentos**: la reserva ocurre antes de argon2, en su propia transacción, con `INSERT … ON CONFLICT`. La IP se bloquea antes que el celular (H-43). El bloqueo empieza al llegar al límite. La ventana corre desde el primer fallo.
- **Hash ficticio**: usa los mismos parámetros y se usa con celular inexistente, malformado, usuario eliminado o sin contraseña. CA-2 mide medianas.
- **Tokens**: 32 bytes en base64url. Se guarda su SHA-256 en `bytea`. Un texto sin forma de token no consulta la base.
- **Orden de candados de T19c**: correcto para bajas y reactivaciones entre administradores. Las otras rutas del módulo no lo siguen (H-51).
- **CI 2**: matriz de tres jobs (aplicación 40 min, API 35, db 240 = medida de T19 × 1,5), con `fail-fast: false`. `verificacion-final` depende de `mutantes` y falla si un job de la matriz falla. CA-20 se comprobó en T20. Riesgo para T23: T19 midió en una máquina de 4 vCPU. Si el repositorio es privado, `ubuntu-latest` tiene 2 vCPU: T23 anota la duración real de db y, si pasa de 240 min, el devops ajusta (`ignoreStatic`, H-T19-5).

## Supuestos que la spec no fijaba (decisiones técnicas del arquitecto)

1. **`Origin` ajeno o ausente sin sesión → 403 `PROHIBIDO`.** Vale para todo método que modifica, también en rutas públicas (`ingresar`, `restablecer`) y sin cookie. El `Origin` se revisa antes que la sesión, así que no hay 401 ni se borra la cookie. Motivo: la defensa CSRF no depende de quién pide y no revela si hay sesión. Así está implementado (`acceso.guard.ts`) y probado (`api/origen.pg.test.ts`, E2E prueba 4).
2. **Dueño sobre un usuario que no gestiona → 404 `NO_ENCONTRADO`, idéntico al inexistente.** Cubre otra tienda, un usuario de plataforma u otro dueño. También a sí mismo en `obtener` fuera de su tienda, `reactivar`, `generarEnlace` y `cerrarSesiones`. Es coherente con 004 (no revelar existencia) y lo impone la RLS además del caso de uso. Única excepción: suspenderse o eliminarse a sí mismo da 403 `PROHIBIDO` (CA-15), porque se revisa antes de buscar. Un id eliminado da 404 para todos.
3. **IP y `devolverIntento`.**
   - La IP es `req.ip` con el proxy de confianza. Sin lista, es la del socket y `X-Forwarded-For` no cuenta. IPv6 cuenta por /64; una IPv4 mapeada cuenta como IPv4.
   - El conteo por IP cuenta fallos (PA-3). Un ingreso correcto devuelve solo el intento que reservó él mismo y levanta el bloqueo solo si lo causó ese intento. Nunca reinicia el conteo de otros.
   - El conteo del celular se reinicia con un ingreso correcto, un `cambiarContrasena` correcto o un `restablecer`. Un celular malformado cuenta solo en la IP. `cambiarContrasena` cuenta solo en el celular, porque quien la usa ya está autenticado.
   - `ACCESO_SUSPENDIDO` (contraseña correcta con usuario o tienda suspendidos) cuenta como fallo en los dos conteos. Si no contara, el 403 frente al 401 sería un oráculo ilimitado de la contraseña de una cuenta suspendida.
4. **Vigencias `[inicio, fin)`**: en el instante `fin` ya no valen.
   - Sesión: vale si `ahora < vence_inactividad_en` y `ahora < vence_en`.
   - Enlace: vale si `ahora < vence_en`.
   - Bloqueo: dura mientras `ahora < bloqueado_hasta`.
   - Ventana de intentos: se reinicia cuando `ahora ≥ ventana_desde + 15 min`.

   Las pruebas usan `fin ± 1 s`, y CA-12 prueba los 15 min exactos.
5. **`salir` cierra solo la sesión de la cookie**: `DELETE … WHERE id = sesionId AND usuario_id = actor`. No recibe ids, así que no puede cerrar otra sesión. Después, ese token da 401 y las demás sesiones siguen (CA-8).
6. **H-45 (ADV2-1) y H-47 (ADV2-10)**: `spec.md` los recoge en «Riesgos conocidos», y su texto coincide con el código. `ingresar` revalida con `FOR SHARE`. `cerrarSesiones` no toma la fila del usuario. La salida usa `CelularNormalizado`, por eso un celular mal guardado da 500 en `listar`. Se corrigió la línea de H-45 para incluir `cerrarOtrasSesiones`, que tiene la misma ventana sobre las sesiones propias. La corrección de H-51 no cambia H-45: `cerrarSesiones` sigue sin tomar la fila del usuario.

## Desvíos del plan que se aceptan (sin tarea)

- **`Origin` después de leer el cuerpo**: el plan decía «antes de leer el cuerpo». El guard corre después del parser JSON de Nest, pero `limiteDeCuerpo` (H-44) ya limitó el tipo y el tamaño (100 KB). Ningún manejador corre con un `Origin` ajeno: no hay efecto observable.
- **zod descarta en vez de rechazar** (`strip` en lugar de `strict`): los campos extra se descartan y no llegan al caso de uso. `tiendaId` sí es parte de los esquemas que lo admiten y se trata: 403 para el dueño, 400 para un rol de plataforma. EO-2 lo cubre.
- **Hash ficticio en el primer uso, no al arrancar**: tras cada arranque, la primera petición sin usuario cuesta dos argon2 (calcular el ficticio y verificar). Pasa una vez por proceso y no dice qué cuenta existe. Si 027 lo pide, se precalienta en `crearApp`.
- **`sesiones_acceso_tienda` y `enlaces_acceso_tienda` son `FOR ALL`**: el dueño podría insertar o actualizar sesiones de su vendedor, aunque solo usa `SELECT` y `DELETE`. El peor valor, tomar la cuenta del vendedor, ya lo tiene con `generarEnlace` (PA-4). Coincide con el texto de ADR 0020. Se acota a `FOR SELECT`/`FOR DELETE` en la próxima migración que toque el acceso.
- **`db/acceso.ts` con 69,05 % de mutantes muertos**: los 26 sobrevivientes son equivalentes justificados (nombres de columna que Drizzle reemplaza por la clave). El umbral de la spec es por paquete (db 87,49 %), y la cobertura por archivo es 100 %.

## Hallazgos que piden tareas

- **H-51 · Dos interbloqueos (40P01 → 500) fuera de las bajas de administradores.** `cambiarEstado` toma al usuario y después borra sus enlaces (`usuario → enlaces`). Otras dos rutas toman primero los enlaces y después al usuario:
  - **`restablecer`**: `DELETE` del enlace → argon2 dentro de la transacción → `UPDATE usuarios`. Frente a un `eliminar` del mismo usuario, `eliminar` espera el enlace y `restablecer` espera al usuario. La ventana es lo que dura argon2.
  - **`generarEnlace`**: `DELETE` de los enlaces viejos → `INSERT` del nuevo, cuya clave foránea toma `FOR KEY SHARE` sobre el usuario, que choca con el `FOR UPDATE` de `eliminar`. Pasa cuando el usuario ya tenía un enlace.

  Reproducido con un Postgres 18 desechable y el mismo orden de sentencias: `ERROR: deadlock detected … while deleting tuple … in relation "enlaces"` en la transacción de `eliminar`, en los dos casos. Es la misma clase que H-43 y H-48, y la lección de H-42 («buscar la clase en todo el módulo») no se aplicó a T19c. Orden único pedido: **la fila del usuario primero**, después sus sesiones, enlaces e intentos. → T22a (prueba roja) y T22b (corrección).
- **H-52 · `packages/config` salió de la matriz de mutantes de CI 2.** En `main`, `ci-mutantes.sh` corría todo `stryker.config.mjs`. La matriz de T20 solo lista aplicación, API y db, así que el `stryker.config.mjs` de config ya no corre en CI. Esta spec cambió `packages/config/src/esquemas.ts` (`PANEL_URL`, lista de proxies) y `log/campos.ts`, y nadie midió esos mutantes. Contradice T4 («sin saltar paquetes»). → T22c.
- **H-53 · La E2E de la cookie no corre en CI.** `tests/e2e/acceso-cookie.spec.ts` (Chromium a través del rewrite del panel: `__Host-` en `http://localhost`, CA-1, CA-9) solo se corrió a mano en T12 y T21. El job `aislamiento-e2e` corre `test` (vitest), que excluye `*.spec.ts`, y su comentario «tests/e2e aún no tiene pruebas» ya no es cierto. Un cambio en el rewrite del panel rompería la sesión sin aviso. → T22c.

## Preguntas de negocio

Ninguna: los seis supuestos y los desvíos son técnicos. PA-1 a PA-5 cubren lo de negocio.
