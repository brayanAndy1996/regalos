-- Violación: un comentario entre SECURITY y DEFINER no impide crear la función SECURITY DEFINER (spec 004, B-5).
CREATE FUNCTION public.caso() RETURNS int LANGUAGE sql SECURITY -- nota
DEFINER AS 'select 1';
