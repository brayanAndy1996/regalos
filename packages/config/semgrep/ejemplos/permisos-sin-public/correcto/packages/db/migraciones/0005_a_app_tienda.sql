-- Correcto: se quita a PUBLIC y se da el permiso solo al rol que lo necesita.
REVOKE ALL ON public.tiendas FROM PUBLIC;
GRANT USAGE ON SCHEMA public TO app_tienda;
GRANT SELECT ON public.tiendas TO app_tienda;
