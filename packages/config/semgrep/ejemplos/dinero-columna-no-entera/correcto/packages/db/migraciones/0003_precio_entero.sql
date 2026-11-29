-- Correcto: entero en céntimos con CHECK. El valor real del cambio no se guarda aquí.
CREATE TABLE precios (
  id uuid PRIMARY KEY,
  precio_centimos integer NOT NULL CHECK (precio_centimos >= 0)
);
