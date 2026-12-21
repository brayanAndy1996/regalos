# ADR 0023 · Respaldo mecánico de los tiempos de CI y de los escenarios ocultos

- Estado: **aceptado** (plan de la spec 028, arquitecto)
- Fecha: 2026-12-21 · Spec: 028-tiempos-ci-y-ocultos · Complementa: ADR 0017 (rutas por rol)

## Contexto

Dos causas raíz se repitieron en 004 y 005 y la regla de parar la línea pide arreglarlas en la fábrica:

- **Tiempos de CI fijados sin medir**. H-23, H-35 y H-37 (004): `timeout-minutes` puesto a ojo o leyendo el workflow. H-49 y H-54 (005): medidas con Stryker incremental, que reutiliza resultados y mide menos de lo que tarda una corrida real, y medidas viejas tras sumar pruebas lentas. Un job que se corta por tiempo deja el PR en rojo horas después y obliga a repetir la corrida.
- **Ocultos congelados con defectos**. 004/T18 y H-50 (005): escenarios que contradecían un CA o no compilaban, descubiertos recién en el paso 8.

Hoy ambas reglas son texto en `_plantilla/tasks.md` y en los agentes. Se leyeron y se incumplieron dos veces.

## Opciones

**Tiempos**

| Opción | A favor | En contra |
| --- | --- | --- |
| **A · Archivo de medidas + guarda estática + guarda de la corrida** | La estática exige una medida con evidencia antes de fijar un `timeout`; la de la corrida contrasta la medida con la duración real en cada PR, sin costo extra | Un archivo más que mantener; un lector de YAML propio |
| B · Solo la guarda de la corrida | Sin archivo nuevo | Un job nuevo entra con su `timeout` a ojo y se descubre al cortarse |
| C · Huella de los pasos de cada job que obligue a medir de nuevo | Detecta pasos nuevos | Complejo; la guarda de la corrida ya ve el efecto (fuera de alcance de 028) |
| D · Seguir con texto | Nada que construir | Ya falló en dos specs |

**Corrida que usa más del 80 % de su `timeout`**: (a) rojo en «Verificación final» · (b) aviso en el resumen. Decidió el usuario el 2026-12-21: (a). Un aviso se ignora, como pasó con H-54.

**Ocultos**

| Opción | A favor | En contra |
| --- | --- | --- |
| **A · Índice por nombre de archivo + tipos con cuenta por EO** | Comprueba que la revisión «EO ↔ CA» quedó escrita por cada EO y que todo compila, sin que nadie lea un oculto | No ve contradicciones de fondo |
| B · Solo la revisión del tester | Nada que construir | Ya falló en 004 y 005 |
| C · Un script que lea los ocultos y busque contradicciones | Iría al fondo | No es mecanizable con fiabilidad y expone su contenido en los logs |
| D · Correr los ocultos en CI antes de implementar | Ve aserciones rotas | Fallan por diseño antes de implementar: no se distingue el fallo esperado del defecto |

## Decisión

**Tiempos: opción A, con rojo al pasar el 80 %.**

1. `.github/medidas-ci.json` lleva una medida por job de `ci-completo.yml` y por fila de la matriz `mutantes`: minutos del job completo, fecha, evidencia (ruta existente o URL de Actions) y, en mutantes, `forzado: true` (medido con `--force`, H-49).
2. `scripts/ci-tiempos.mjs` (Node sin dependencias, en el job `cambios`) sale en rojo si falta una medida o sobra una, si `timeout < 1,5 × minutos`, si `1,5 × minutos > 360` (hay que partir el job), si una medida de mutantes no es forzada o si su evidencia no existe. `cambios` y `verificacion-final` quedan exentos por una lista nombrada con su motivo.
3. El mismo script, con `--corrida`, corre en «Verificación final» con `actions: read` solo en ese job: lee la duración real de cada job del intento y sale en rojo si alguno pasó el 80 % de su `timeout`. No se fusiona hasta medir de nuevo y actualizar el archivo.
4. El YAML se lee con un lector restringido a las formas que usa hoy el flujo; una forma nueva sale con error y obliga a ampliar el lector.

**Ocultos: opción A.**

5. `scripts/ci-ocultos.mjs --indice` (en «Rutas por rol», todo push) mira solo nombres de archivo `holdout/EO-<n>-*.test.ts`, `spec.md` y `resultados.md`: cada EO tiene su línea `EO-<n> ↔ CA-<m>…: sin contradicción`, cada CA existe y ninguna línea cita un EO sin archivo.
6. `--tipos` (en `liviano`) exige `holdout/tsconfig.json` y corre `tsc --noEmit` sobre él; imprime solo `NNN: EO-<n> · <k> errores de tipos`, nunca la salida del compilador.
7. Quedan exentas, por lista nombrada, 003, 004 y 005 (congeladas antes de la regla y ya en la suite de regresión) y `_plantilla`.

## Consecuencias

- **Límite honesto**: ninguna de las dos guardas habría atrapado EO-3 ni EO-5 de 005 (H-50): compilaban y su revisión se podía escribir. La guarda obliga a que la revisión exista por EO y a que compile; la contradicción de fondo sigue a cargo del tester y del paso 8.
- Todo `timeout` nuevo o cambiado en `ci-completo.yml` lleva su medida con evidencia en el mismo PR; sumar pruebas lentas a un paquete de la matriz obliga a medir otra vez cuando la corrida lo muestre.
- La medida puede ser falsa: la estática no lo ve y la de la corrida solo mide los jobs que corrieron en ese PR.
- Un error de tipos en un oculto revela a quien implementa el número del EO afectado; se acepta frente a enterarse en el paso 8.
- Cada spec A nueva deja `holdout/tsconfig.json`. El filtro `cambios` de `ci-liviano.yml` cuenta `docs/specs/*/holdout/**` como código para que `liviano` no se salte.
- `ci-liviano.yml` queda sin medidas: corre en todo push y un `timeout` corto se ve al primer push.
- El hook bloquea a devops todo Bash con la palabra del canario; el script se prueba con `pnpm test:hooks` y se ejecuta sin nombrar esas carpetas en el comando.
