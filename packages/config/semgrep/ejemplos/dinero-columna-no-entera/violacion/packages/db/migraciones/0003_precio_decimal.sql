-- VIOLA dinero-columna-no-entera: dinero como numeric.
CREATE TABLE precios (
  id uuid PRIMARY KEY,
  precio numeric(10, 2) NOT NULL
);
