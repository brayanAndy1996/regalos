# ADR 0021 · Texto libre e identificadores en el contrato: sin caracteres de control y UUID en minúsculas

- Estado: **aceptado** (T16a de la spec 005, arquitecto; corrige H-39 y H-40 de la ronda adversarial 1)
- Fecha: 2026-11-30 · Spec: 005-acceso-y-sesiones · Complementa: ADR 0010 (no lo reemplaza)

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
