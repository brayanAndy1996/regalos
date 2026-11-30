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
- [ ] ¿Filtra, valida o serializa entrada de afuera? → entrada hostil: getters y Proxy que lanzan, subclases de `Array` (`Symbol.species`, `toJSON`, métodos propios), `length` enorme o arreglos dispersos, ciclos, parámetros posicionales (validar solo el de su posición, nunca «el último válido»). El filtro nunca lanza, acota antes de recorrer, copia plano y lo prueba la ronda adversarial (003, H-12, H-16 a H-18)
- [ ] ¿Toca secretos o variables de entorno? → solo en `packages/config`, validadas con zod; nada secreto en `NEXT_PUBLIC_*`
- [ ] ¿Cambia la base? → migración compatible con la versión anterior del código (expandir primero, contraer después)
- [ ] ¿Encola trabajos? → `encolar()` dentro de la misma transacción; manejador idempotente
- [ ] ¿Sube o sirve archivos? → solo vía `AlmacenArchivos`
