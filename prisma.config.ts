// Prisma 7 configuration. Prisma Migrate owns every schema change from now on (see prisma/migrations).
// The CLI doesn't read .env files itself: locally DATABASE_URL comes from .env.local; on Vercel from its settings.
import { defineConfig } from "prisma/config";

try {
  process.loadEnvFile(".env.local");
} catch {
  /* no .env.local (e.g. on Vercel): use the real environment */
}

export default defineConfig({
  schema: "prisma/schema.prisma",
  migrations: { path: "prisma/migrations" },
  datasource: { url: process.env.PRISMA_URL ?? process.env.DATABASE_URL ?? "" },
});
