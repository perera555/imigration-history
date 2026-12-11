import "server-only";
import { PrismaPg } from "@prisma/adapter-pg";
import { Pool } from "pg";
import { PrismaClient } from "./generated/prisma/client";

// One client per server instance (kept across hot reloads in dev). Used by the commercial
// modules (organisations, licences, subscriptions, audit). Existing features keep using lib/db.ts.
const globalForPrisma = globalThis as unknown as { __prismaUtc?: PrismaClient };

export function prisma(): PrismaClient {
  if (!globalForPrisma.__prismaUtc) {
    const connectionString = process.env.DATABASE_URL;
    if (!connectionString) throw new Error("DATABASE_URL is not set.");
    const pool = new Pool({ connectionString, max: Number(process.env.DB_POOL_MAX) || 3 });
    // The Prisma pg adapter drops the zone offset when reading timestamptz values, so a database whose
    // TimeZone isn't UTC (e.g. a local Postgres on Asia/Colombo) shifted every date. Run sessions in UTC.
    pool.on("connect", (client) => {
      client.query("SET TIME ZONE 'UTC'").catch(() => {});
    });
    globalForPrisma.__prismaUtc = new PrismaClient({ adapter: new PrismaPg(pool) });
  }
  return globalForPrisma.__prismaUtc;
}
