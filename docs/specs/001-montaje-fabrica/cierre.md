# 001 · Cierre
Fusión: PR #1 a `main` desde `claude/vibrant-albattani-w17iup` (junto con la Fase 0), 2026-11-29, por pedido explícito del usuario
Decisiones: TypeScript 6.0.3 (typescript-eslint aún no admite la 7); Node 26 en imágenes y `engines >=22.12`; pnpm se instala con npm porque Node 26 ya no trae corepack; `pnpm lint` corre sin turbo; el check requerido para proteger `main` es «Verificación final» del CI completo.
Hallazgos: H-1 alta (corregido y re-verificado), H-3 media (pendiente para una spec D de la fábrica), H-2, H-4, H-5 y H-6 bajas. Detalle en `docs/specs/HALLAZGOS.md`.
Ajustes a la fábrica: `devops.md` verifica desde clon limpio y detiene procesos; `frontend.md`, `backend.md` y `movil.md` detienen procesos; nota de Drizzle en ADR 0012.
Desviación de la metodología: la rama no fue `spec/001-montaje-fabrica` porque esta conversación solo puede subir a su propia rama; T4 no se repitió con un agente para H-1: el orquestador aplicó la corrección de un archivo y re-verificó.

## Métricas
Horas: 0,7 (primer commit de T1 a cierre) · Costo/tokens: ≈ 0,85 M tokens de subagentes (9 tareas) más el orquestador · Escalamientos: 0 · Hallazgos (b/m/a): 4/1/1 · Rendimiento a la primera: 7/9 (T4 por H-1; T9 tocó configuración de contracts por H-2) · Mutantes muertos: no aplica (D) · Defectos escapados: 0 (se actualiza si aparecen)
