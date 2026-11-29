-- VIOLA tiempo-timestamp-sin-zona
CREATE TABLE eventos (
  id uuid PRIMARY KEY,
  creado_en timestamp NOT NULL
);
