-- VIOLA permisos-regalos-app-solo-membresia: regalos_app lee sin envoltorio y hereda los permisos de app_tienda.
GRANT SELECT ON tiendas TO regalos_app;
GRANT app_tienda TO regalos_app;
