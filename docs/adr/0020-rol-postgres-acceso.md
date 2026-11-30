# ADR 0020 · Rol de Postgres y envoltorio del acceso: `app_acceso` y `enAcceso`

- Estado: **aceptado** (paso 3 de la spec 005, arquitecto; dentro de lo aprobado por el usuario el 2026-11-30)
- Fecha: 2026-11-30 · Spec: 005-acceso-y-sesiones · Complementa: ADR 0008, 0011 y 0019 (no los reemplaza)

## Contexto

El ingreso y la validación de cada petición ocurren **antes** de saber quién pide: no hay `ContextoTienda` ni `ContextoPlataforma` todavía, y la consulta debe ver la sesión, el usuario y el estado de su tienda (ADR 0011). Ninguna consulta corre fuera de un envoltorio (ADR 0019). Además, cuando un dueño suspende o elimina a su vendedor, sus sesiones se borran **en la misma transacción** (CA-6), pero `enTienda` no debe leer ninguna fila de `sesiones`, intentos ni enlaces (CA-18). En Postgres, un `DELETE … WHERE` exige permiso y política de `SELECT` sobre la fila: no se puede borrar sin poder leer.

## Opciones

| Opción | A favor | En contra |
| --- | --- | --- |
| **A · Rol `app_acceso` y envoltorio `enAcceso`** con dos alcances (global y de una tienda) | Mínimo privilegio: solo las cuatro tablas del acceso y `tiendas (id, estado)`; el camino sin autenticar no ve pedidos ni clientes; el dueño queda acotado a su tienda por RLS | Un rol y un envoltorio más; dos valores nuevos de `app.ambito` |
| B · `enPlataforma` con un contexto de sistema `acceso` | Nada nuevo en la base | El código que atiende peticiones anónimas tendría los permisos de plataforma (pedidos, clientes); un error en el ingreso expone todo |
| C · `app_plataforma` con un `app.ambito = 'acceso'` | Sin rol nuevo | Los permisos de tabla siguen siendo los de plataforma; la protección depende de que ninguna política futura olvide el ámbito |
| D · Funciones `SECURITY DEFINER` para ingresar y validar | Superficie mínima | Prohibido (ADR 0008, semgrep); la guarda de SQL no ve dentro |
| E · `enTienda` para lo del dueño, `enPlataforma` para lo del administrador, `enAcceso` solo para ingresar | Reusa envoltorios | `app_tienda` necesitaría leer `sesiones` para borrarlas (rompe CA-18) o el borrado iría en otra transacción (rompe CA-6) |
| F · Usuario de login `regalos_acceso` con su propio pool | Aislamiento por conexión | Un pool más; ADR 0019 ya descartó un pool por rol hasta 027 |

## Decisión

**Opción A.**

**Rol.** `app_acceso` NOLOGIN, creado por migración; `regalos_app` es miembro con `INHERIT FALSE, SET TRUE` (la única forma de `GRANT … TO regalos_app` que admite semgrep). Entra en la lista cerrada de literales de `SET LOCAL ROLE` de `envoltorios.ts`.

**Envoltorio** (`packages/db/src/envoltorios.ts`, mismos pasos 1 a 6 y guarda de SQL final de ADR 0019):

```ts
type ContextoAcceso = ({ readonly alcance: 'global' } | { readonly alcance: 'tienda'; readonly tiendaId: string }) & Marca<'acceso'>;
crearContextoAccesoGlobal(): ContextoAcceso;
contextoAccesoDeTienda(ctx: ContextoTienda): ContextoAcceso;   // la tienda sale de un ContextoTienda ya construido por el guard
enAcceso<T>(ctx: ContextoAcceso, fn: (tx: Tx) => Promise<T>): Promise<T>;
```

- `SET LOCAL ROLE app_acceso`; `app.ambito` = `'acceso'` (global) o `'acceso-tienda'`; `app.tienda_id` = la tienda, o el UUID nulo `00000000-0000-0000-0000-000000000000` en el global (así ninguna política falla por parámetro ausente y ninguna tienda real coincide).
- La comprobación antes del `COMMIT` mira también `app.ambito` (rol, tienda y ámbito iguales a los fijados).
- ESLint: `enAcceso`, `crearContextoAccesoGlobal` y `contextoAccesoDeTienda` solo en `packages/aplicacion/src/acceso`, `packages/db` y pruebas. El alcance global lo usan ingresar, validar, salir, restablecer, las rutas propias de la sesión y las del administrador; el de tienda, las del dueño sobre su vendedor.

**Permisos** (todo `INSERT` y `UPDATE` con lista de columnas; peor valor de cada una)

| Tabla | `app_acceso` | Peor valor y por qué no daña |
| --- | --- | --- |
| `usuarios` | `SELECT` todas; `INSERT (tienda_id, rol, nombre, celular, creado_en, actualizado_en)`; `UPDATE (estado, hash_contrasena, actualizado_en)` | `rol` y `tienda_id` no se actualizan: nadie se mueve de tienda ni sube de rol. `estado = 'eliminado'` de otro: en alcance de tienda la política lo limita a su vendedor. `hash_contrasena` arbitrario: solo lo escribe `restablecer` y `cambiarContrasena` con argon2. `creado_en` falso (pasado o futuro): es informativo, ninguna vigencia ni cupo lo lee, y no se actualiza |
| `sesiones` | `SELECT`, `INSERT (usuario_id, token_hash, creada_en, ultimo_uso_en, vence_inactividad_en, vence_en)`, `UPDATE (ultimo_uso_en, vence_inactividad_en)`, `DELETE` | `vence_en = 'infinity'`: no está en el `UPDATE`; `vence_inactividad_en` nunca pasa de `vence_en` (`CHECK`) |
| `intentos_ingreso` | `SELECT`, `INSERT`, `UPDATE (fallos, ventana_desde, bloqueado_hasta)`, `DELETE`; solo alcance global | `bloqueado_hasta = 'infinity'`: bloquea a una cuenta, que ya puede bloquear cualquiera 15 min (riesgo aceptado en la spec) |
| `enlaces_acceso` | `SELECT`, `INSERT (usuario_id, token_hash, tipo, creado_en, vence_en)`, `DELETE`; sin `UPDATE` | Usar el enlace es `DELETE … WHERE token_hash = $1 AND $ahora < vence_en RETURNING usuario_id`: de dos usos simultáneos solo uno recibe la fila, y no hay columna que «reabrir» |
| `tiendas` (de 004) | `SELECT (id, estado)`; solo alcance global | Solo lectura |

**Quién escribe cada columna al insertar** (decisión del 2026-11-30, antes de T10; vale para las cuatro tablas)

| Columna | Quién | Por qué |
| --- | --- | --- |
| `id` (`usuarios`, `sesiones`, `enlaces_acceso`) | La base: `DEFAULT uuidv7()`; fuera del `INSERT` | Es un identificador, no una fecha: nadie lee el instante que lleva dentro, y así ningún caso de uso elige ids |
| `usuarios.estado` | La base: `DEFAULT 'activo'`; fuera del `INSERT` | Toda alta nace activa; no depende del tiempo y una columna menos en la lista |
| `usuarios.hash_contrasena` | Nadie al insertar (`NULL`); fuera del `INSERT` | Solo `restablecer` y `cambiarContrasena` lo fijan (CA-13) |
| Toda marca de tiempo (`creado_en`, `actualizado_en`, `creada_en`, `ultimo_uso_en`, `vence_*`, `ventana_desde`, `bloqueado_hasta`) | La aplicación, con la hora del `Reloj` como parámetro; **sin `DEFAULT`** en la base | Regla de la spec (nunca `now()`): las pruebas corren con `relojSimulado` y una marca de la base saldría de otro reloj. Sin default, olvidarla da `23502` en vez de una hora equivocada en silencio |

Así, en Drizzle `estado` lleva `.default('activo')` y las marcas siguen `notNull()` sin default; la migración `0003_acceso.sql` igual. `tiendas.creada_en DEFAULT now()` (004) no cambia: es otra spec y `app_acceso` no la escribe.

`app_tienda` y `app_plataforma`: `SELECT (id, tienda_id, rol, nombre, estado)` en `usuarios` con sus políticas de siempre (`tienda_id = app.tienda_id` y `app.ambito = 'plataforma'`); nada en `sesiones`, `intentos_ingreso` ni `enlaces_acceso`. `app_publico`: nada.

**Políticas de `app_acceso`** (`ENABLE` + `FORCE` en las cuatro tablas; sin `missing_ok`)

- Global: `USING (current_setting('app.ambito') = 'acceso')` con el mismo `WITH CHECK`, en las cuatro tablas y en `tiendas`.
- De tienda: en `usuarios`, `FOR SELECT` con `ámbito = 'acceso-tienda' AND tienda_id = app.tienda_id`; `FOR INSERT` y `FOR UPDATE` con eso **y** `rol = 'vendedor'` (el dueño nunca escribe su propia fila ni crea otro rol). En `sesiones` y `enlaces_acceso`, `EXISTS` sobre `usuarios` con la misma condición de vendedor de la tienda.

**Validación de cada petición**: una sola sentencia en alcance global, con la hora del `Reloj` como parámetro (nunca `now()`):
`UPDATE sesiones s SET ultimo_uso_en = $ahora, vence_inactividad_en = LEAST($ahora + inactividad, s.vence_en) FROM usuarios u LEFT JOIN tiendas t ON t.id = u.tienda_id WHERE s.token_hash = $hash AND s.usuario_id = u.id AND $ahora < s.vence_inactividad_en AND $ahora < s.vence_en AND u.estado = 'activo' AND (u.tienda_id IS NULL OR t.estado = 'activa') RETURNING …`. La inactividad sale de la política del rol (PA-2) que guarda la sesión al crearse.

## Consecuencias

- El camino sin autenticar solo alcanza las tablas del acceso y el estado de las tiendas; ni pedidos ni clientes.
- El dueño no puede tocar fuera de su tienda ni a otro dueño aunque el caso de uso se equivoque: lo frena la RLS (CO-09 a nivel de base para `usuarios`).
- Toda alta y todo cambio de `usuarios` pasan `creado_en`/`actualizado_en` con la hora del `Reloj`; las pruebas de T5 que insertan sin ellas se ajustan (lista en `plan.md` de 005, «Columnas al insertar»).
- `tests/aislamiento` (roles y catálogo) suma `app_acceso`, sus membresías y sus permisos por columna; cada columna fuera de la lista se prueba con `42501`.
- El job de mutantes de `packages/db` suma `enAcceso` y los constructores nuevos.
- 027 replica la membresía en producción; si un día se separa el pool por rol (opción F), `app_acceso` es el primer candidato.
- 026 borra los datos personales de usuarios eliminados e intentos viejos; 005 solo deja el estado `eliminado`.
