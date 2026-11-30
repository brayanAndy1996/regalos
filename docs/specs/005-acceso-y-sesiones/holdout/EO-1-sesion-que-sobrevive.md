# EO-1 · Una sesión que sigue sirviendo cuando ya no debería

Riesgo 2 y 3 (el más dañino: no se ve en pantalla). Prueba: `EO-1-sesion-que-sobrevive.test.ts`.

- **Dado** las dos tiendas y los seis usuarios inventados, varias sesiones abiertas por usuario y la sesión usada justo antes del cambio (un caché de validación quedaría lleno).
- **Cuando** ocurre cada causa: el dueño suspende o elimina a Beto; T1 pasa a `suspendida` en la base; el administrador cierra las sesiones de Beto, suspende o elimina a Ana; Beto restablece con un enlace o cambia su contraseña desde otra sesión; Ana sale o cierra las otras; el reloj simulado cruza 12 h (administrador, operador) o 30 d (el resto) sin uso, o el tope de 90 d desde el ingreso con la sesión usada cada 10 h o cada 29 d.
- **Entonces** el token muerto da 401 `NO_AUTENTICADO` con la cookie borrada en las 12 rutas no públicas (un 403 o un 200 sería sesión viva) y en 12 peticiones paralelas posteriores; las filas de `sesiones` quedan como manda CA-6 (0, o 1 al cambiar la contraseña); las sesiones que debían vivir viven; reactivar no resucita un token; un eliminado no entra ni se reactiva; una sesión muerta no cambia ninguna fila ni crea enlaces. Bordes `[inicio, fin)`: a 12 h exactas cae el operador; a 90 d - 1 s sirve y a 90 d exactos cae.

Hoy falla: la API responde 500 «no implementado» (y sin las tablas de 0003 la siembra ni arranca).
