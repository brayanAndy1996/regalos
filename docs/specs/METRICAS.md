# Métricas

Una fila por spec cerrada; la llena devops desde `cierre.md`. Cada 5 specs, el orquestador presenta al usuario un resumen.

| Spec | Nivel | Horas | Costo | Escalamientos | Hallazgos b/m/a | A la primera | Mutantes | Escapados |
| --- | --- | --- | --- | --- | --- | --- | --- | --- |
| 001-montaje-fabrica | D | 0,7 | ≈ 0,85 M tokens (subagentes) | 0 | 4/1/1 | 78 % (7/9) | — | 0 |
| 002-bash-por-rol | D | 0,45 | n/d (se toma del uso de la sesión) | 0 | 2/1/0 | 83 % (10/12) | n/a | 0 |
| 003-config-y-logger | A | 2,9 | n/d (se toma del uso de la sesión) | 0 | 7/6/0 | 85 % (17/20) | 97,47 % | 0 |
| 004-aislamiento-tiendas | A | 13,2 | n/d (se toma del uso de la sesión) | 0 | 3/11/1 | n/d (7 de 28 tareas nacieron de devolución) | 89,09 % (db) · 97,70 % (config) | 0 |
| 005-acceso-y-sesiones | A | 11,0 | n/d (se toma del uso de la sesión) | n/d | 9/8/0 | n/d (22 de 46 tareas se añadieron durante la ejecución) | 87,49 % (db) · 96,77 % (aplicación) · 98,25 % (API) · 96,17 % (config) | 0 |
| 028-tiempos-ci-y-ocultos | D | 2,8 (≈ 493 desde la redacción; pausa de 20 días sin commits, no cuenta) | n/d (se toma del uso de la sesión) | n/d (confirmar) | 3/1/0 | n/d (no hay registro por tarea; reintento de CI por H-64) | n/a (scripts de CI con pruebas de caja negra: 33 + 18) | 0 |
