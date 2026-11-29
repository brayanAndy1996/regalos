import { defineConfig } from 'drizzle-kit';
import { cargarConfig, esquemaMigraciones } from '@regalos/config';

const config = cargarConfig(esquemaMigraciones);

export default defineConfig({
  dialect: 'postgresql',
  schema: './src/schema.ts',
  out: './migraciones',
  dbCredentials: { url: config.baseDatosUrl },
});
