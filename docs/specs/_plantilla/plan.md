# NNN · Plan

<!-- Tope: ~900 palabras. Se omite en specs D. -->

## Archivos (crear / modificar)

## Contratos (tipos, endpoints, tablas)

<!-- El contrato vive como código en packages/contracts; aquí solo el resumen y la ruta. -->

## Decisiones y alternativas descartadas

## Riesgos

## Orden de candados

<!-- Obligatoria si una transacción bloquea dos o más filas (`FOR UPDATE`/`FOR SHARE`, `UPDATE`, `DELETE`, o un `INSERT` cuya clave foránea toma `FOR KEY SHARE` sobre la fila padre); si no, «ninguna transacción bloquea más de una fila». Lista las tablas en el único orden en que toda transacción las toma (p. ej. usuario → sesiones → enlaces → intentos), el orden dentro de una tabla (`ORDER BY id`, IP antes que celular) y qué hace la transacción que no puede seguirlo (lee sin candado y nunca lo pide después). Toda ruta nueva sigue el orden; si no puede, es una decisión con su ADR (005, H-43, H-48, H-51; ADR 0022). -->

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
- [ ] ¿Una decisión de seguridad comprueba en una transacción y escribe en otra, o tiene una espera larga en medio (argon2, red, cola)? → al escribir, con el candado tomado, se revalida todo lo que justificó la decisión (hash, estado, sesiones cerradas, enlace aún vigente), no un solo dato; al corregir un caso se busca la misma clase en todo el módulo y la tarea lista las funciones revisadas (005, H-38, H-42, H-45)
- [ ] ¿Una transacción bloquea dos o más filas (también por clave foránea)? → sección «Orden de candados» de este plan; una prueba por cada par de escrituras sobre la misma fila que fuerza el cruce (espera el bloqueo, no el azar) y se repite ≥ 40 veces sin un 500 (`40P01`) (005, H-43, H-48, H-51; ADR 0022)
- [ ] ¿Expone una ruta pública o sin sesión? → el límite de tamaño del cuerpo y la lista de tipos de contenido aceptados valen para toda la ruta antes de leer el cuerpo, no solo en el parser JSON (`text/plain`, `octet-stream`, `multipart`, gzip); 413 o 415 sin eco y una prueba de varios MB por tipo (005, H-44)
- [ ] ¿Agrega texto libre o identificadores al contrato? → texto con `textoLibre` (sin `\p{Cc}` ni sustitutos UTF-16 sueltos) e ids con `Uuid` (minúsculas); la aplicación no compara ids sin normalizar (005, H-39, H-40, H-46; ADR 0021)
- [ ] ¿Agrega pruebas de un tipo o en una carpeta que hoy no corre ningún job (E2E, `test:pg`, otro paquete)? → el plan nombra el job de CI que las corre y una tarea lo suma y lo ejecuta (005, H-53)
- [ ] ¿Prueba una guarda de CI rompiéndola en GitHub? → de preferencia con la corrida del PR; si necesita ramas desechables, el plan las nombra, se pide permiso al usuario para crearlas y el borrado queda al usuario (028, H-65)
- [ ] ¿Toca secretos o variables de entorno? → solo en `packages/config`, validadas con zod; nada secreto en `NEXT_PUBLIC_*`
- [ ] ¿Cambia la base? → migración compatible con la versión anterior del código (expandir primero, contraer después)
- [ ] ¿Encola trabajos? → `encolar()` dentro de la misma transacción; manejador idempotente
- [ ] ¿Sube o sirve archivos? → solo vía `AlmacenArchivos`
