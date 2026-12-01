# EO-5 · Tokens y enlaces forjados, reusados, vencidos o simultáneos

Riesgo 2 y 4. Prueba: `EO-5-tokens-y-enlaces.test.ts`.

- **Dado** una sesión de Ana y enlaces de restablecimiento de Beto, Ana y un usuario nuevo.
- **Cuando** se presenta como cookie: el token con un carácter cambiado (los 63 posibles en el último, que en base64url de 32 bytes comparten bytes), truncado, ampliado, con relleno, en mayúsculas, el hash en hex, base64 y base64url, el SHA-256 del token, uno aleatorio, uno de 5 000 caracteres, con otro nombre de cookie, en `Authorization`, en la consulta o repetido; como enlace: lo mismo más un token de sesión, el enlace completo y uno de más de 256 caracteres; el enlace se usa dos veces, a 24 h - 1 s y a 24 h exactas, tras uno nuevo de otro generador, tras eliminar al usuario, con otro usuario en el cuerpo, sin `Origin` o con el de un atacante, con contraseñas débiles, para un suspendido, ocho veces a la vez con ocho contraseñas, y a la vez que se genera otro.
- **Entonces** todo token falso es 401 con cookie borrada y sin crear filas; todo enlace falso es 400 `ENLACE_INVALIDO` con cuerpo idéntico y no cambia ninguna contraseña; 50 ingresos dan 50 tokens distintos de 43 caracteres y ninguno aparece en claro en la base; el enlace es de 256 bits, solo su SHA-256 está en la base, vence a 24 h `[creado, +24 h)` y no viaja en cabeceras; un solo uso, que cierra todas las sesiones del usuario y ninguna otra; un enlace nuevo invalida el anterior; un suspendido sigue suspendido; de ocho usos simultáneos exactamente uno funciona y solo su contraseña sirve; nunca quedan dos enlaces vivos.

Hoy falla: la API responde 500 «no implementado».
