-- Correcto: las políticas se habilitan y se fuerzan en la tabla.
ALTER TABLE notas_prueba ENABLE ROW LEVEL SECURITY;
ALTER TABLE notas_prueba FORCE ROW LEVEL SECURITY;
