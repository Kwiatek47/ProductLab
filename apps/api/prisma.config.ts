import { defineConfig } from 'prisma/config';

export default defineConfig({
  schema: 'prisma/schema.prisma',
  migrations: { path: 'prisma/migrations' },
  // `prisma generate` runs without a database (lint, typecheck, Docker build),
  // so DATABASE_URL is required only by the commands that connect.
  datasource: { url: process.env.DATABASE_URL ?? '' },
});
