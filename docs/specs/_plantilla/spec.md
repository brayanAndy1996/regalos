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

- **CA-1**: Dado …, cuando …, entonces … (verificable, con valores exactos: céntimos, horas de Lima, códigos HTTP)

## Casos de oro que aplican

<!-- CO-xx de 02-requerimientos.md según el módulo (03-arquitectura.md «Casos de oro por módulo»), o «ninguno». -->

## Preguntas abiertas

## Decisiones del usuario

- AAAA-MM-DD: …
