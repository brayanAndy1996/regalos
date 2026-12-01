# EO-2 · Escalada de privilegios

Riesgo 2. Prueba: `EO-2-escalada-de-privilegios.test.ts`.

- **Dado** Beto (vendedor), Elsa (operador), Fito (repartidor), Ana y Carla (dueños) y Dante (administrador), con sesión cada uno.
- **Cuando** los tres primeros llaman las ocho rutas de `usuarios.*` sobre cada usuario; Ana llama sobre Dante, Elsa y Fito; Ana y Dante se suspenden o eliminan a sí mismos; Carla crea administradores, operadores, repartidores, otro dueño, con `tiendaId` propio o de T1, con `rol` raro y con campos inyectados (`estado`, `hash_contrasena`, `id`, `tienda_id`, `__proto__`, clave `rol` repetida); Dante crea con tienda faltante, de más o inexistente; Ana lista con `tiendaId` ajeno y con cabeceras `x-rol`/`x-tienda-id`; Beto cambia contraseña mandando `rol`, `tiendaId` e `id` de Ana.
- **Entonces** 403 `PROHIBIDO` en toda ruta de gestión de un rol sin permiso y la tabla `usuarios` queda idéntica; el dueño ve 404 idéntico al de un inexistente sobre cuentas de plataforma y no puede generarse un enlace a ellas; a sí mismo 403 (el único administrador, 403 o 409); la creación excedida es 403, 400 o 409 y nunca crea un rol de plataforma ni un usuario fuera de su tienda; lo inyectado se rechaza o no cambia lo creado (vendedor de T2 sin contraseña); la lista del dueño solo trae su tienda y ninguna respuesta contiene un hash.

Hoy falla: la API responde 500 «no implementado».
