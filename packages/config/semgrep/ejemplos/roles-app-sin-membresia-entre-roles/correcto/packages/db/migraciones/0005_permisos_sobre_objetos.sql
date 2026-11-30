-- Correcto: los app_* reciben permisos sobre objetos; solo regalos_app es miembro, sin herencia.
GRANT app_tienda, app_plataforma TO regalos_app WITH INHERIT FALSE;
GRANT SELECT, INSERT ON public.notas_prueba TO app_tienda, app_plataforma;
