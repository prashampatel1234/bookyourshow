import 'dotenv/config';
import { defineConfig } from 'prisma/config';

// Used by the Prisma CLI only. Migrations need a direct connection when
// DATABASE_URL points at a pooler; locally both are the same.
// process.env (not env()) so that `prisma generate` also works during image builds.
export default defineConfig({
  schema: 'prisma/schema.prisma',
  migrations: { path: 'prisma/migrations', seed: 'tsx prisma/seed.ts' },
  datasource: { url: process.env.DIRECT_URL || process.env.DATABASE_URL || '' },
});
