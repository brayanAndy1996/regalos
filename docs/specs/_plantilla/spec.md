# NNN · Nombre
Nivel: A | B | C | D · Estado: borrador · Requerimientos: RF-…, HU-…, RNF-… · ADR: …

<!-- Tope: ~900 palabras. Se citan requerimientos por ID, no se copian. Términos según el glosario de 01-definiciones-base.md. -->

## Objetivo

## Alcance

## Fuera de alcance

## Nivel de riesgo

1. Dinero o stock: ¿un error produce un precio, descuento, envío, comisión, liquidación o stock incorrecto? sí/no · motivo en una línea
2. Datos ajenos: ¿un error expone datos de otra tienda o datos personales de clientes y destinatarios (nombre, celular, dirección, dedicatoria, captura de pago)? sí/no · …
3. Invisible: ¿el error sería difícil de notar a simple vista (céntimo acumulado, comisión mal sumada, stock fantasma)? sí/no · …
4. Combinaciones o concurrencia: ¿promociones × combos × variantes × tiendas, o acciones simultáneas (local y marketplace, reservas que vencen)? sí/no · …
5. Costo externo o cliente real: ¿un error genera mensajes pagados de WhatsApp o publicidad, o le escribe a un cliente real? sí/no · …

Regla: **A** si sí a (1) o (2) y al menos otro sí; también (5) con (1) o (2). **B** con 2 o más sí en otras combinaciones, o (5) con cualquier otro sí. **C** con un sí. **D** sin ninguno.
Resultado → **?**: qué pruebas exige el nivel (ver `docs/04-metodologia.md` «Niveles de riesgo A–D»).

## Criterios de aceptación

<!-- Si (2) es sí: ¿qué texto libre puede llegar a la salida (valores, nombres de clave, tipos, contextos, códigos, señales)? Cada uno con su CA que lo acote; un hueco cerrado en un campo suele estar abierto en el vecino (003, H-11, H-14, H-15). -->
<!-- Un filtro de datos debe seguir siendo útil para operar: un CA con el caso real, p. ej. el error de pg envuelto por Drizzle (003, H-13). -->
<!-- Cuando la regla sea de seguridad, escribe el CA para cada punto de entrada (importar y llamar, build y arranque), no solo para el primero (003, H-19). -->
<!-- Si la spec agrega una regla de texto (semgrep, lint) para una garantía de seguridad, agrega también el CA de su barrera real: una prueba del catálogo o del valor ya armado que falla aunque la regla se evada (004, H-27, H-32). Si el nivel exige un umbral en CI (cobertura, mutantes), un CA dice que el job corrió de verdad y salió en rojo al romperlo (004, H-23). -->
<!-- Si (4) es sí: un CA por cada par de acciones que pueden correr a la vez sobre el mismo recurso (dos ingresos, baja y restablecimiento, dos bajas cruzadas), con el resultado esperado y «nunca 500»; la ronda 1 no probó ingresos correctos simultáneos y el interbloqueo llegó a la ronda 2 (005, H-43, H-48, H-51). -->

- **CA-1**: Dado …, cuando …, entonces … (verificable, con valores exactos: céntimos, horas de Lima, códigos HTTP)

## Casos de oro que aplican

<!-- CO-xx de 02-requerimientos.md según el módulo (03-arquitectura.md «Casos de oro por módulo»), o «ninguno». -->

## Riesgos conocidos

<!-- Opcional: lo que ningún CA puede cerrar y se acepta, con su mitigación (p. ej. 003: un celular escrito con letras). -->

## Preguntas abiertas

## Decisiones del usuario

- AAAA-MM-DD: …
