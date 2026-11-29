# ADR 0004 · Flujo de ramas: `main` es producción y todo entra por pull request

- Estado: **aceptado** (decisión del usuario, 2026-11-29)
- Paso: 0.3 · formaliza `00-notas-planificacion.md`

## Contexto

Varias conversaciones y agentes trabajan en paralelo. Lo que está en `main` es lo que se despliega.

## Opciones

| Opción | A favor | En contra |
| --- | --- | --- |
| **Rama por spec + PR a `main` con CI en verde** | Simple; una sola rama larga; cada fusión es desplegable | Exige CI confiable y rápido |
| Git Flow (`develop`, `release`) | Ensayo previo a producción | Ramas largas y fusiones dobles sin beneficio a esta escala |
| Push directo a `main` | Rápido | Sin revisión ni CI obligatorio; incompatible con la fábrica |

## Decisión

- `main` es producción. **Nadie hace push directo** (rama protegida).
- Cada spec trabaja en `spec/NNN-nombre`; otras conversaciones, en su propia rama.
- Se fusiona solo por **pull request con el CI completo (nivel 2) en verde**.
- La fusión a `main` dispara el despliegue (ADR 0015).

## Consecuencias

- Las migraciones de base de datos deben ser compatibles con la versión anterior del código (expandir primero, contraer después), porque el despliegue no es instantáneo y debe poder revertirse.
- Protección de rama en GitHub: CI obligatorio, sin fusiones forzadas.
- Un push de solo documentación no dispara el CI (metodología).
