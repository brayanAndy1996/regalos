# EO-3 · CO-09 por HTTP: la otra tienda no distingue lo ajeno de lo inexistente

Riesgo 2. Prueba: `EO-3-otra-tienda-por-http.test.ts`.

- **Dado** Carla (dueño de T2) con sesión y, en T1, Ana, un vendedor vivo (Gael), un vendedor eliminado (Beto) y, aparte, Dante (administrador).
- **Cuando** Carla llama `obtener`, `suspender`, `reactivar`, `eliminar`, `generarEnlace` y `cerrarSesiones` con cada uno de esos ids y con un id inexistente; con ids deformados (mayúsculas, espacios, `%00`, barras, inyección, sin guiones, entre llaves); con el id de Beto en la consulta o el cuerpo y otro en la ruta; Ana hace lo mismo sobre Carla; Carla lista y crea con celulares de T1 en tres formatos; T1 pasa a suspendida.
- **Entonces** estado 404 y cuerpo idéntico al del inexistente (sin nombrar tienda, usuario, celular ni el id pedido); ids deformados dan 400 o 404, nunca 500 ni acción; `usuarios` y `sesiones` quedan intactas; el administrador sí ve a todos; `listar` de Carla trae solo a Carla y con `tiendaId` de T1 da 403; `CELULAR_EN_USO` es el mismo cuerpo para un celular de otra tienda que para uno propio; un dueño con la tienda suspendida recibe 401 en todo.

Hoy falla: la API responde 500 «no implementado».
