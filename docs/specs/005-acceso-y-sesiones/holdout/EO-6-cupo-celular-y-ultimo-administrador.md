# EO-6 · Cupo de RF-002, celular único y último administrador con llamadas simultáneas

Riesgo 4. Prueba: `EO-6-cupo-celular-y-ultimo-administrador.test.ts`.

- **Dado** T1 con dueño y vendedor, T2 con dueño y sin vendedor, y un segundo administrador (Gina) sembrado por SQL.
- **Cuando** 12 altas de vendedor llegan a la vez a T2 (del dueño y del administrador); se suspende y elimina al vendedor de T1 mientras se crean otros seis; 10 altas de operador o repartidor a la vez; dos tiendas piden el mismo celular a la vez (tres rondas); el mismo celular llega en cuatro formatos a la vez; Dante y Gina se suspenden o eliminan entre sí a la vez (cinco rondas y una de eliminar).
- **Entonces** exactamente un alta entra y once son 409 `CUPO_DE_ROL_LLENO`; la base nunca tiene dos vendedores vivos por tienda; suspendido ocupa cupo, eliminado lo libera, y un eliminado no se reactiva; los roles de plataforma no tienen cupo (10 de 10); de dos altas con el mismo celular entra una y la otra es 409 que no nombra tiendas ni usuarios; el celular de un suspendido no se reutiliza y el de un eliminado sí, sin heredar contraseña; nunca quedan cero administradores activos y todo 409 es `ULTIMO_ADMINISTRADOR`.

Hoy falla: la API responde 500 «no implementado».
