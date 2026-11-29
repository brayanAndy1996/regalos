# ADR 0014 · Archivos: almacenamiento compatible con S3 detrás de un puerto

- Estado: **aceptado** (puerta humana 2, 2026-11-29)
- Fecha: 2026-11-29 · Paso: 0.3

## Contexto

Hay dos clases de archivos:

- **Públicos**: fotos de productos. Deben cargar rápido en 4G (RNF-05).
- **Privados**: capturas de Yape o Plin y fotos de entrega. Son datos personales (Ley 29733, RNF-08).

RNF-07 exige respaldos fuera del VPS, así que de todos modos hace falta un almacenamiento externo.

## Opciones

| Criterio | A · Disco del VPS (volumen) | B · S3 compatible externo (Cloudflare R2, Backblaze B2) | C · MinIO en el VPS |
| --- | --- | --- | --- |
| Costo | 0, pero consume el disco del VPS | R2: 10 GB gratis, luego ~US$ 0.015/GB; sin cobro por descarga | 0 + RAM (~200 MB) |
| Velocidad de las fotos | Las sirve el VPS, lejos del Perú | Red de distribución con nodos cercanos | Las sirve el VPS |
| Respaldo de los archivos | Hay que copiarlos fuera (a un S3) | Ya están fuera del VPS | Hay que copiarlos fuera |
| Si se pierde el VPS | Se pierde lo no respaldado | No se pierde nada | Se pierde lo no respaldado |
| Migrar de VPS | Copiar el volumen | Nada que mover | Copiar el volumen |
| Operación | Vigilar el disco | Una cuenta más | Un servicio más |

## Decisión

**Puerto `AlmacenArchivos`** en `packages/integraciones` con dos adaptadores:

- `DiscoLocal`: por defecto en desarrollo y pruebas (la app arranca sin credenciales, RNF-10).
- `S3`: en producción, contra **Cloudflare R2**, con dos depósitos: `publico` (fotos de productos, servido por `img.<dominio>`) y `privado` (capturas y fotos de entrega, sin acceso público).

Reglas para todo archivo subido:

- Entra por la API (no directo al depósito). Máximo 5 MB.
- Se valida el tipo por contenido, no por extensión, y **se vuelve a codificar** con `sharp` (WebP, máximo 1600 px + miniatura). Eso elimina metadatos (ubicación del teléfono) y contenido oculto.
- El nombre guardado es un identificador aleatorio; nunca el nombre original ni datos del cliente.

Reglas adicionales para privados:

- Solo se leen a través de la API, que comprueba sesión y rol (operador o administrador; el repartidor solo sus entregas) y entrega un enlace firmado de 5 minutos.
- Una captura pertenece a un solo pedido; se guarda su huella para detectar reutilización.
- Retención propuesta: se borran 90 días después de entregado o cancelado el pedido (trabajo programado).
- Nunca aparecen en logs ni en el seguimiento público.

## Consecuencias

- El dominio debe administrarse en Cloudflare (plan gratis) para servir `img.<dominio>`.
- El VPS y R2 están fuera del Perú: la política de privacidad debe declarar esa transferencia.
- Las miniaturas se generan en el worker.
- Si el usuario prefiere no abrir otra cuenta: opción A con el mismo puerto; los archivos entrarían en el respaldo diario.
