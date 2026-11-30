-- Correcto: regalos_app solo es miembro, sin heredar, de los roles de la aplicación.
GRANT app_tienda, app_publico, app_plataforma TO regalos_app WITH INHERIT FALSE;
