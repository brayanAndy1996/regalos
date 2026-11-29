import { validarConfigWebAlArrancar } from "@regalos/config/web";

// Se ejecuta una vez al arrancar `next start`: si la config es inválida, el proceso sale con 1.
export function register(): void {
  validarConfigWebAlArrancar("marketplace");
}
