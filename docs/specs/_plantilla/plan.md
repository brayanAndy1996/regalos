# NNN · Plan

<!-- Tope: ~900 palabras. Se omite en specs D. -->

## Archivos (crear / modificar)

## Contratos (tipos, endpoints, tablas)

<!-- El contrato vive como código en packages/contracts; aquí solo el resumen y la ruta. -->

## Decisiones y alternativas descartadas

## Riesgos

## Checklist de la fábrica

- [ ] ¿Toca datos de otra tienda? → consulta solo con `enTienda` / `enPublico` / `enPlataforma`, tabla con RLS y prueba en `tests/aislamiento` (recurso ajeno = 404)
- [ ] ¿Toca dinero? → `Centimos` / `PuntosBasicos`, aritmética solo en `dominio/dinero`, columnas `integer` `_centimos` y casos de oro
- [ ] ¿Toca stock? → solo vía el servicio de reservas (`aplicacion/inventario`), nunca descontar sin reserva previa
- [ ] ¿Envía WhatsApp o llama a Meta? → solo vía `enviarWhatsApp()`; simulador por defecto, envío real solo con `META_ENVIO_REAL=si`
- [ ] ¿Toca fechas u horas? → guardado en UTC (`timestamptz`), evaluado en America/Lima solo en `dominio/tiempo`, hora actual por `Reloj`, vigencias `[inicio, fin)`
- [ ] ¿Toca datos personales? → Ley 29733: nada en logs ni mensajes de error (logger con lista de campos permitidos, ADR 0018), datos inventados en pruebas
- [ ] ¿Toca secretos o variables de entorno? → solo en `packages/config`, validadas con zod; nada secreto en `NEXT_PUBLIC_*`
- [ ] ¿Cambia la base? → migración compatible con la versión anterior del código (expandir primero, contraer después)
- [ ] ¿Encola trabajos? → `encolar()` dentro de la misma transacción; manejador idempotente
- [ ] ¿Sube o sirve archivos? → solo vía `AlmacenArchivos`
