import "server-only";
import { PrismaPg } from "@prisma/adapter-pg";
import { PrismaClient } from "./generated/prisma/client";

// One client per server instance (kept across hot reloads in dev). Used by the commercial
// modules (organisations, licences, subscriptions, audit). Existing features keep using lib/db.ts.
const globalForPrisma = globalThis as unknown as { __prisma?: PrismaClient };

export function prisma(): PrismaClient {
  if (!globalForPrisma.__prisma) {
    const connectionString = process.env.DATABASE_URL;
    if (!connectionString) throw new Error("DATABASE_URL is not set.");
    globalForPrisma.__prisma = new PrismaClient({
      adapter: new PrismaPg({ connectionString, max: Number(process.env.DB_POOL_MAX) || 3 }),
    });
  }
  return globalForPrisma.__prisma;
}
