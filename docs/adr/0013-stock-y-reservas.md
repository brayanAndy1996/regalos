# ADR 0013 · Concurrencia de stock y vencimiento de reservas

- Estado: **aceptado** (puerta humana 2, 2026-11-29)
- Fecha: 2026-11-29 · Paso: 0.3

## Contexto

- RF-040 a RF-043, RNF-03: el stock disponible nunca es negativo, aunque el local y el marketplace vendan a la vez (CO-06).
- CO-08: la reserva de un pedido con Yape o Plin vence a los 30 minutos.
- Ataques catalogados: última unidad por dos canales, confirmar dos veces, reserva que vence mientras se confirma el pago, proceso que muere a la mitad.

## Opciones

| Opción | Cómo funciona | Evaluación |
| --- | --- | --- |
| **A · Actualización condicional atómica** | `UPDATE … SET reservado = reservado + n WHERE fisico − reservado >= n`; si afecta 0 filas, no hay stock | Una sola sentencia; Postgres bloquea la fila y vuelve a evaluar la condición tras esperar. Imposible olvidar el bloqueo |
| B · Leer con `SELECT … FOR UPDATE` y luego escribir | Bloqueo explícito de fila | Correcto, pero son dos pasos: basta olvidar el bloqueo una vez para tener el defecto |
| C · Transacciones `SERIALIZABLE` | Postgres detecta conflictos | Correcto, pero obliga a reintentar en todas partes |
| D · Columna de versión (optimista) | Reintentar si otro cambió la fila | Muchos reintentos justo cuando hay competencia |
| E · Calcular el stock sumando movimientos | Sin contador | Lento y con carreras si no se bloquea |

## Decisión

**Opción A**, concentrada en el **servicio de reservas** (`packages/aplicacion/src/inventario/`), el único código que puede escribir en las tablas de stock.

Modelo:

- Todo producto tiene al menos una variante; el stock vive en `existencias` (una fila por variante) con `stock_fisico` y `reservado`. Disponible = `stock_fisico − reservado`.
- Restricción en la base: `CHECK (reservado >= 0 AND reservado <= stock_fisico)`. Es la última barrera aunque el código falle.
- `reservas` (por línea de subpedido) con estado `activa → confirmada | liberada` y `vence_en`.
- `movimientos_stock` solo admite inserciones: es la auditoría (RF-043).

Operaciones (cada una en una transacción):

| Operación | Sentencia clave | Si afecta 0 filas |
| --- | --- | --- |
| Reservar | `UPDATE existencias SET reservado = reservado + n WHERE variante_id = $1 AND stock_fisico − reservado >= n` | «Sin stock»: se deshace todo el pedido |
| Confirmar | `UPDATE reservas SET estado = 'confirmada' WHERE id = $1 AND estado = 'activa'`, luego baja `stock_fisico` y `reservado` | Ya estaba procesada: no se descuenta dos veces |
| Liberar | `UPDATE reservas SET estado = 'liberada' WHERE id = $1 AND estado = 'activa'`, luego baja `reservado` | Ya estaba procesada |
| Venta en local | `UPDATE existencias SET stock_fisico = stock_fisico − n WHERE … AND stock_fisico − reservado >= n` | «Sin stock» |
| Ajuste manual | Igual, sin dejar `stock_fisico` por debajo de `reservado` | Rechazado |

- **Combos**: se descomponen en variantes, se suman cantidades por variante y se reserva **en orden de identificador** (evita interbloqueos). Un combo no tiene stock propio.
- **Pedido de varias tiendas**: todas las reservas van en una transacción. Si una línea falla, no se reserva nada.
- Interbloqueo o conflicto: el envoltorio reintenta la transacción hasta 3 veces.
- El mismo patrón de «contador con tope» se usa para el límite de usos de un cupón y el cupo de una franja.
- Crear pedido acepta una clave de idempotencia: un reintento por mala señal no crea dos pedidos.

### Vencimiento de reservas (CO-08)

- Al crear el pedido con Yape o Plin se guarda `vence_en = ahora + 30 min` y, **en la misma transacción**, se encola un trabajo diferido para esa hora (ADR 0012).
- Además, un barrido cada minuto vence lo que haya quedado atrás. Es la red de seguridad.
- Ambos llaman al mismo caso de uso, idempotente: `UPDATE pedidos SET estado = 'vencido' WHERE id = $1 AND estado = 'pago_pendiente' AND vence_en <= $ahora`; si afecta una fila, libera sus reservas.
- **Confirmar pago contra vencimiento**: las dos transiciones compiten por la misma fila del pedido con actualización condicional. Gana la primera; la otra afecta 0 filas y responde «el pedido ya venció» o no hace nada.
- La hora llega por un puerto `Reloj`: las pruebas adelantan el tiempo sin esperar.
- Pago contra entrega: la reserva no vence sola; dura hasta que la tienda confirma o rechaza (RF-041).

## Consecuencias

- Regla automática: semgrep prohíbe escribir en `existencias`, `reservas` y `movimientos_stock` fuera del servicio de reservas.
- Pruebas obligatorias contra PostgreSQL real: CO-06 con muchas transacciones simultáneas; CO-07; CO-08 con reloj simulado; conciliación (la suma de movimientos coincide con `existencias`).
- Punto de negocio sin definir (puerta humana 2): si el cliente ya subió su captura y el operador aún no la revisa a los 30 minutos, hoy el pedido vencería. Se propone que subir la captura pause el vencimiento.
