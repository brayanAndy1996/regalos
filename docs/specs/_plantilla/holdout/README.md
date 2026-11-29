# NNN · Escenarios ocultos

**Solo el tester lee y escribe esta carpeta** (lo hace cumplir el hook de rol). Quien implementa nunca la ve.

- Solo en specs de nivel A: de 3 a 6 escenarios que quien implementa no conoce.
- El tester los escribe en el paso 4 y los corre en el paso 8.
- Un archivo por escenario: `EO-1-nombre.md` con Dado / cuando / entonces y valores exactos, más la prueba que lo ejecuta.
- Parten de los casos de oro del módulo y de `docs/specs/ATAQUES.md`, sin repetir criterios de `spec.md`.
