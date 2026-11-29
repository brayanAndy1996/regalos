CREATE TABLE eventos (
  id uuid PRIMARY KEY,
  creado_en timestamptz NOT NULL,
  confirmado_en timestamp with time zone,
  entrega date NOT NULL
);
