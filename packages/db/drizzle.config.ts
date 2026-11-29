import { defineConfig } from 'drizzle-kit';

export default defineConfig({
  dialect: 'postgresql',
  schema: './src/schema.ts',
  out: './migraciones',
  dbCredentials: { url: process.env.DATABASE_URL ?? 'postgres://regalos:regalos@localhost:5432/regalos' },
});
