# Hallazgos

Cada hallazgo medio o alto se cierra con su cambio en la fábrica (commit), o con «ninguno» y la razón. Severidad: baja / media / alta.

| Spec | Hallazgo | Severidad | Causa raíz | Estación | Cambio en la fábrica (commit) |
| --- | --- | --- | --- | --- | --- |
| 001 | H-1 · El build de Docker fallaba en un clon limpio: `apps/marketplace/public` vacía no se versiona | alta | Verificación hecha sobre el árbol de trabajo, no sobre un clon | devops (T4) | `devops.md`: verificar siempre desde un clon limpio; CI 2 también construye desde un checkout limpio |
| 001 | H-2 · La prueba de tipos del contrato necesitó un `tsconfig.test.json` | baja | La plantilla de paquete no incluía `test/` en la comprobación de tipos | devops (T1) | ninguno: resuelto en el paquete; se revisa al crear el siguiente paquete con `turbo gen` |
| 001 | H-3 · El hook de rol no controla Bash: un rol podría escribir fuera de sus carpetas con la terminal | media | Los hooks `PreToolUse` sobre Write/Edit no ven comandos de shell | hook | Spec 002 (D, ADR 0017): el hook también evalúa Bash por el texto del comando (heurístico; `disallowedTools` no filtra comandos, solo quita herramientas enteras, y se usa para `PowerShell` y `Monitor`) y el check de CI «Rutas por rol» compara las rutas de cada commit con su trailer `Rol:` |
| 001 | H-4 · Encolar en la transacción usa un campo interno de Drizzle (`tx.session.client`) | baja | API pública de Drizzle sin acceso al cliente de la transacción | backend (T2) | ninguno: versión fijada; se revisa al actualizar Drizzle (anotado en ADR 0012) |
| 001 | H-5 · Procesos de Next quedaron vivos y ocuparon los puertos 3001/3002 | baja | Los agentes no detenían lo que levantaban | frontend (T3) | `frontend.md`, `backend.md`, `movil.md` y `devops.md`: detener procesos al terminar |
| 001 | H-6 · Lista transitoria de archivos exentos de `sin-process-env`, `no-console` y `aislamiento-db` | baja | Aún no existen config validada, logger ni envoltorios de tienda | devops (T5) | Deuda: la spec de acceso (A) y la de configuración vacían la lista en `eslint.config.mjs` |
