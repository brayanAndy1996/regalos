# ADR 0022 · Orden único de candados en el acceso: el usuario primero

- Estado: **aceptado** (T22d de la spec 005, arquitecto; recoge lo que corrigieron T19c y T22b)
- Fecha: 2026-12-01 · Spec: 005-acceso-y-sesiones · Complementa: ADR 0020 (no lo reemplaza)

## Contexto

El acceso tiene cuatro tablas que se bloquean en las mismas transacciones: `usuarios`, `sesiones`, `enlaces_acceso` e `intentos_ingreso`. Cuatro veces apareció la misma clase de defecto: dos transacciones toman dos filas en orden contrario, Postgres corta una con `40P01` y el cliente ve un 500.

- H-43: IP y celular en `ingresar`.
- H-48: el objetivo y la lista de administradores en las bajas (T19c).
- H-51: `restablecer` y `generarEnlace` tomaban el enlace antes que el usuario, y `eliminar` al revés (T22b).

Cada corrección arregló su par sin fijar una regla para todo el módulo. La siguiente ruta que toque al usuario y a sus filas puede repetir el defecto.

## Opciones

| Opción | A favor | En contra |
| --- | --- | --- |
| **A · Un orden único: la fila del usuario primero, después sus sesiones, enlaces e intentos (entre los intentos, la IP antes que el celular)** | Sin ciclos por construcción: quien tiene al usuario solo espera filas que otros sueltan sin esperar al usuario. Es una regla corta que se puede revisar | Toma un candado más en rutas que antes no lo tomaban (`salir`, `cerrarOtrasSesiones`, `cerrarSesiones`). Obliga a ubicar el enlace sin bloquearlo antes de tomar al usuario |
| B · Reintentar la transacción ante `40P01` | No cambia el orden | Esconde la causa. Cada reintento cuesta un `deadlock_timeout` (1 s). argon2 dentro de un reintento duplica el costo. Lo descartó T19c («no vale solo reintentar») |
| C · `SERIALIZABLE` o un candado consultivo por usuario | Una sola llave por usuario | Con `SERIALIZABLE` los fallos pasan a `40001` y siguen pidiendo reintento. Un candado consultivo no lo ve la RLS ni lo revisa el lint, y convive mal con los candados de fila que ya toman las claves foráneas |

## Decisión

**Opción A.** Reglas, documentadas en el código en `bloquearUsuario` (`packages/aplicacion/src/acceso/datos.ts`):

1. Toda transacción que escribe sesiones, enlaces o intentos de un usuario conocido toma **primero** su fila de `usuarios`. Usa `FOR UPDATE` (`bloquearUsuario`), o `FOR SHARE` en el paso final de `ingresar`, que solo crea una sesión. Recién después toma sus sesiones, enlaces e intentos.
2. Entre los intentos, la **IP antes que el celular** (H-43).
3. Las bajas y reactivaciones toman al objetivo y a **todos los administradores no eliminados**, en una sola sentencia `ORDER BY id` (T19c). Es la única transacción que sostiene más de un usuario.
4. Una transacción que sostiene filas de intentos **sin** haber tomado al usuario lee al usuario sin candado y nunca lo pide después. Es el caso del paso 1 de `ingresar` y del de `cambiarContrasena`. `validarSesion` solo actualiza su fila de sesión y lee al usuario sin candado.
5. argon2 corre **fuera** de toda transacción. Al volver, se comprueba otra vez con el candado tomado: el hash y el estado en `ingresar` y `cambiarContrasena`; en `restablecer`, que el enlace siga ahí (`DELETE … RETURNING`).
6. El candado se toma antes de comprobar el estado. Si una baja ganó, se ve `eliminado` y la operación termina con su error con nombre: `NO_ENCONTRADO` o `ENLACE_INVALIDO`.

Un enlace sigue siendo de un solo uso. `restablecer` lo ubica con un `SELECT` sin candado y calcula argon2. Después toma al usuario y lo gasta con `DELETE … RETURNING`, filtrando por el mismo `usuario_id`. De dos usos simultáneos, solo uno recibe la fila. Si algo falla antes del `COMMIT`, el enlace no se gasta.

## Consecuencias

- Las pruebas que fuerzan cada cruce son ADV2-11 (bajas de administradores) y `interbloqueo-enlaces.pg.test.ts` (aplicación y API, 40 repeticiones). Los usos simultáneos del mismo enlace los prueba `enlaces.pg.test.ts`.
- `cerrarSesiones` y `cerrarOtrasSesiones` ahora toman al usuario. Un ingreso que ya pasó su revalidación (`FOR SHARE`) termina antes del cierre, y el cierre borra su sesión. La ventana de H-45 se reduce a un ingreso cuya revalidación llega después del cierre, que equivale a un ingreso posterior (`spec.md`, «Riesgos conocidos»).
- Toda ruta nueva del acceso, o de otra spec, que toque sesiones, enlaces o intentos de un usuario sigue estas reglas. Si no las sigue, es un hallazgo de revisión: ninguna regla automática lo comprueba todavía. El paso 11 de 005 lleva el orden a la plantilla del plan y a la lista del adversario (H-48, H-51).
