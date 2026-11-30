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
- [ ] ¿Da permisos sobre una tabla ajena o compartida (cola, extensión, tabla de otra spec)? → el ADR lista, por rol, las columnas y los estados que puede escribir, y justifica cada columna con su peor valor (otra tienda en `data`, estado final como `completed`, `infinity`, prioridad máxima, `policy` que bloquea a todos); nada de `INSERT` sin lista de columnas; una prueba por columna o estado fuera de la lista (`42501` o rechazo del trigger) (004, H-24, H-30)
- [ ] ¿Reutiliza conexiones, sesiones o procesos (pool, worker)? → lista el estado que persiste entre usos (rol, `SET` y GUC, `search_path`, zona horaria, `READ ONLY`, cursores `WITH HOLD`, sentencias preparadas, `LISTEN`, tablas temporales, bloqueos de sesión) y cómo se limpia (`DISCARD ALL` al devolver); una prueba que lo contamina y lo mira en el uso siguiente (004, H-25)
- [ ] ¿Un envoltorio entrega el control a una función del llamador (`fn(tx)`)? → supón que `fn` hace lo peor: `COMMIT`, `ROLLBACK` o `SAVEPOINT` propios, guardar `tx` y usarlo después, tocar el estado interno; el envoltorio lo comprueba al cerrar (`txid`, estado de la sesión) y no expone setters de su estado (004, H-29, H-31)
- [ ] ¿Borra, trunca o siembra datos (arnés, seed, script)? → comprueba el entorno real (base, usuario, `ENTORNO`) antes de actuar y falla en `produccion`; el esquema de config de pruebas no acepta `produccion` (004, H-28)
- [ ] ¿Una garantía descansa en una regla de texto (semgrep, lint)? → la regla es aviso temprano; el plan nombra la barrera real, que mira el catálogo o el valor ya armado (`pg_policies`, `pg_class.relforcerowsecurity`, `pg_proc.prosecdef` y `proconfig`, la guarda en tiempo de ejecución), y `violacion/` incluye las evasiones de la fila «Reglas de texto» de `ATAQUES.md` (004, H-26, H-27, H-32)
- [ ] ¿Toca secretos o variables de entorno? → solo en `packages/config`, validadas con zod; nada secreto en `NEXT_PUBLIC_*`
- [ ] ¿Cambia la base? → migración compatible con la versión anterior del código (expandir primero, contraer después)
- [ ] ¿Encola trabajos? → `encolar()` dentro de la misma transacción; manejador idempotente
- [ ] ¿Sube o sirve archivos? → solo vía `AlmacenArchivos`
