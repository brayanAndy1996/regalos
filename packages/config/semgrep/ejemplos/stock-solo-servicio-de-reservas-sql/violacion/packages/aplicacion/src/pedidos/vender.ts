// VIOLA stock-solo-servicio-de-reservas-sql: SQL directo sobre existencias.
export const sql = 'UPDATE existencias SET stock_fisico = stock_fisico - 1 WHERE variante_id = $1';
