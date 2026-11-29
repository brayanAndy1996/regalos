// Leer stock no está prohibido: solo escribirlo.
export const sql = 'SELECT stock_fisico, reservado FROM existencias WHERE variante_id = $1';
