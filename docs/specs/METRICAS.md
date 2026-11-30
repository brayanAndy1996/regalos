# Métricas

Una fila por spec cerrada; la llena devops desde `cierre.md`. Cada 5 specs, el orquestador presenta al usuario un resumen.

| Spec | Nivel | Horas | Costo | Escalamientos | Hallazgos b/m/a | A la primera | Mutantes | Escapados |
| --- | --- | --- | --- | --- | --- | --- | --- | --- |
| 001-montaje-fabrica | D | 0,7 | ≈ 0,85 M tokens (subagentes) | 0 | 4/1/1 | 78 % (7/9) | — | 0 |
| 002-bash-por-rol | D | 0,45 | n/d (se toma del uso de la sesión) | 0 | 2/1/0 | 83 % (10/12) | n/a | 0 |
| 003-config-y-logger | A | 2,9 | n/d (se toma del uso de la sesión) | 0 | 7/6/0 | 85 % (17/20) | 97,47 % | 0 |
| 004-aislamiento-tiendas | A | 13,2 | n/d (se toma del uso de la sesión) | 0 | 3/11/1 | n/d (7 de 28 tareas nacieron de devolución) | 89,09 % (db) · 97,70 % (config) | 0 |
