-- Spec 004 · Roles de la aplicación (ADR 0019). Los usuarios de login (regalos_app, regalos_migrador,
-- regalos_cola) los crea infra/; aquí solo los roles NOLOGIN y sus membresías.
-- regalos_app no hereda nada: cada envoltorio cambia de rol con SET LOCAL ROLE dentro de su transacción.
CREATE ROLE app_tienda NOLOGIN;
--> statement-breakpoint
CREATE ROLE app_plataforma NOLOGIN;
--> statement-breakpoint
CREATE ROLE app_publico NOLOGIN;
--> statement-breakpoint
-- Dueña de las vistas de `publico`; solo el migrador es miembro, para asignarle las vistas.
CREATE ROLE regalos_vistas NOLOGIN;
--> statement-breakpoint
-- SET queda en TRUE, su valor por defecto: el envoltorio puede asumir el rol, pero no heredarlo.
GRANT app_tienda, app_plataforma, app_publico TO regalos_app WITH INHERIT FALSE;
--> statement-breakpoint
GRANT regalos_vistas TO regalos_migrador WITH INHERIT FALSE;
