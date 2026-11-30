# EO-4 · Enumeración de cuentas y fuerza bruta

Riesgo 2. Prueba: `EO-4-enumeracion-y-fuerza-bruta.test.ts`.

- **Dado** el reloj simulado y los intentos vacíos; Ana, Beto (eliminado o suspendido según el caso), Carla sin contraseña y un celular inexistente.
- **Cuando** se ingresa con: clave errada, celular inexistente, eliminado, sin contraseña, mal formado, otro prefijo y vacío; con suspendido o tienda suspendida con clave errada y con la correcta; con 9 muestras de cada tipo para medir medianas; con seis formas de escribir el celular de Ana (5 fallos y un 6.º correcto); 20 intentos errados simultáneos; 31 intentos con celulares distintos cambiando `X-Forwarded-For`, `X-Real-IP` y `Forwarded`; contraseñas de 129 y 600 caracteres; JSON roto, tipos que no son texto y claves de más.
- **Entonces** todo fallo es 401 `CREDENCIALES_INVALIDAS` byte por byte igual y sin cookie; solo con la clave correcta aparece 403 `ACCESO_SUSPENDIDO`; las medianas de inexistente, eliminado, sin contraseña y mal formado son al menos la mitad de la de clave errada; el 6.º intento en cualquier formato es 429, igual para un celular inexistente; 4 fallos y un éxito reinician el conteo; pasados 15 min + 1 s se entra; de 20 simultáneos exactamente 5 son 401 y 15 son 429; a la IP se la bloquea en el 31.º sin importar las cabeceras; la clave del conteo es un SHA-256; 129 caracteres es 400 más rápido que argon2 y sin eco; ningún 400 repite el celular o la contraseña (incluido el error de JSON roto, que el cuerpo de Nest hoy repite); el token solo sale en `Set-Cookie` con `HttpOnly; Secure; SameSite=Lax; Path=/` y sin `Domain`; el log no contiene celular, claves, token, IP ni nombre.

Hoy falla: la API responde 500 «no implementado» y el 400 de JSON roto repite el cuerpo.
