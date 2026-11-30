# ADR 0021 · Texto libre e identificadores en el contrato: sin caracteres de control y UUID en minúsculas

- Estado: **aceptado** (T16a de la spec 005, arquitecto; corrige H-39 y H-40 de la ronda adversarial 1)
- Fecha: 2026-11-30 · Spec: 005-acceso-y-sesiones · Complementa: ADR 0010 (no lo reemplaza)
- Ampliado: 2026-11-30 (T18b, arquitecto; corrige H-46 de la ronda adversarial 2): Unicode bien formado, ver «Ampliación: sustitutos UTF-16 sueltos»

## Contexto

La ronda adversarial 1 (T15) encontró dos entradas que el contrato `acceso` dejaba pasar tal cual:

- **H-40 (ADV-17):** un `nombre` con NUL (U+0000) en `usuarios.crear` llegaba a Postgres, que lo rechaza con `22021`, y la API respondía 500 en vez de 400. El contrato aceptaba cualquier carácter en el texto libre.
- **H-39 (ADV-15):** `z.uuid()` acepta mayúsculas y el caso de uso comparaba el id del actor con el pedido como texto: un administrador que escribe su propio id en mayúsculas se suspendía o eliminaba a sí mismo (200 en vez de 403).

La validación de entrada es del contrato (ADR 0010): lo que el contrato admite, la aplicación y la base deben poder tratarlo sin errores 500 ni dobles grafías.

## Opciones

| Opción | A favor | En contra |
| --- | --- | --- |
| **A · El contrato rechaza caracteres de control en el texto libre y normaliza los UUID a minúsculas al validar** | Un solo lugar; toda capa de abajo recibe una grafía única; 400 de zod sin eco de la entrada; el tipo exportado sigue siendo `string` | Una respuesta que la API devuelve se vuelve a validar con el mismo esquema (inocuo: ya está en minúsculas) |
| B · Cada caso de uso normaliza y limpia lo que recibe | No toca el contrato | Se repite en cada caso de uso y se olvida en el siguiente (así nació H-39) |
| C · Mapear `22021` de Postgres a 400 en el filtro de errores | Cubre cualquier texto | La entrada ya viajó hasta la base; el error dice poco al cliente; no resuelve los demás caracteres de control |
| D · `transform` de zod para los UUID | Normaliza igual | Cambia el esquema a una tubería: el OpenAPI de salida pierde el `format: uuid` |

## Decisión

**Opción A**, en `packages/contracts/src/acceso.ts`:

- `Uuid = z.uuid().toLowerCase()`: valida en cualquier grafía y entrega minúsculas (es un `overwrite`, no un `transform`: el tipo y el esquema OpenAPI no cambian). Todo id del contrato usa `Uuid`. La aplicación puede comparar ids como texto, pero sigue normalizando por su cuenta los que no vienen del contrato (T16b).
- `textoLibre(largoMaximo)`: `trim`, entre 1 y `largoMaximo` caracteres y sin caracteres de control Unicode `\p{Cc}` (C0, DEL y C1, NUL incluido). El mensaje es fijo y no repite la entrada (CA-19). Hoy lo usa `nombre` de `usuarios.crear`; todo texto libre nuevo del contrato lo usa.
- No aplica a la contraseña (PA-1 admite cualquier carácter y nunca se guarda en claro), al token de `restablecer` ni al celular de `ingresar` (uno malformado sigue el camino del hash ficticio, CA-2).

## Consecuencias

- ADV-17 da 400 desde el contrato, antes del caso de uso; ADV-15 llega al caso de uso con el id en minúsculas.
- Los tipos exportados no cambian (`string`); los clientes no se rompen.
- Los caracteres de formato (`\p{Cf}`, como los de ancho cero) siguen permitidos: no rompen la base. Si un día molestan en la interfaz, se decide en su spec.
- Una spec que agregue texto libre al contrato y no use `textoLibre` es un hallazgo de revisión (no hay regla automática que lo compruebe todavía).

## Ampliación: sustitutos UTF-16 sueltos (T18b, H-46)

### Contexto

La ronda adversarial 2 (T17, ADV2-6) mandó un sustituto UTF-16 suelto (por ejemplo U+D800 sin su pareja) en el `nombre` de `usuarios.crear` y en la contraseña de `restablecer`. JSON lo admite (`"\ud800"`), zod lo deja pasar y, al codificarse en UTF-8 para Postgres o para argon2, se vuelve U+FFFD sin avisar: el nombre se guarda distinto de lo enviado y dos contraseñas distintas (`…\uD800…` y `…\uDBFF…`) dan el mismo hash.

### Opciones

| Opción | A favor | En contra |
| --- | --- | --- |
| **A · El contrato rechaza las cadenas mal formadas en `textoLibre` y en `Contrasena` (400, mensaje fijo)** | Mismo lugar que la decisión de arriba; ninguna capa de abajo recibe algo que no pueda codificar; no se pierde información | Una contraseña con un sustituto suelto deja de ser aceptable (ningún teclado la produce) |
| B · Reemplazar el sustituto por U+FFFD en el contrato (`toWellFormed`) | Nunca da 400 | Es justo la pérdida silenciosa que se quiere evitar: sigue igualando contraseñas distintas |
| C · Validar en cada caso de uso | No toca el contrato | Se repite y se olvida (como H-39) |

### Decisión

**Opción A.** En `packages/contracts/src/acceso.ts`, `bienFormado(texto)` comprueba que no haya ningún sustituto suelto con `/\p{Cs}/u` (con la bandera `u` un par válido es un solo punto de código y no coincide). Equivale a `!texto.isWellFormed()`, que no se usa porque es ES2024 y la `lib` del monorepo es ES2023, y porque la expresión corre igual en los clientes que validan con el contrato (panel y app), como ya lo hace `\p{Cc}`.

- `textoLibre`: se rechaza con el mismo mensaje fijo de los caracteres de control («El texto tiene caracteres no permitidos.»).
- `Contrasena`: se rechaza antes de normalizar a NFC, con «La contraseña tiene caracteres no permitidos.». PA-1 sigue: «cualquier carácter» es cualquier carácter Unicode; un sustituto suelto no es un carácter.
- Ningún mensaje repite la entrada (CA-19).

### Consecuencias

- ADV2-6 da 400 en `usuarios.crear` y en `restablecer`; nunca se guarda un U+FFFD ni se iguala un hash.
- `ingresar` y `cambiarContrasena` también usan `Contrasena`: una contraseña mal formada da 400 de validación antes del caso de uso, igual que una de más de 128 caracteres. No revela si la cuenta existe (no depende de ella) y no cuenta como intento fallido.
- Los tipos exportados y el esquema OpenAPI no cambian (es un `refine`/`transform` sobre `string`).
- El token de `restablecer` y el celular de `ingresar` siguen sin esta regla: el token se compara por su hash y uno mal formado no coincide; el celular malformado sigue el camino del hash ficticio (CA-2).
