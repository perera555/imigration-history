import "server-only";
import { getDb } from "./db";

/**
 * Fixed-window rate limit shared by every server instance (stored in the database).
 * Returns true when this attempt is allowed. Counts the attempt either way.
 */
export async function allow(key: string, limit: number, windowSeconds: number): Promise<boolean> {
  const sql = await getDb();
  const [row] = await sql<{ count: number }[]>`
    insert into rate_limits (key, window_start, count) values (${key}, now(), 1)
    on conflict (key) do update set
      count = case when rate_limits.window_start < now() - make_interval(secs => ${windowSeconds}) then 1 else rate_limits.count + 1 end,
      window_start = case when rate_limits.window_start < now() - make_interval(secs => ${windowSeconds}) then now() else rate_limits.window_start end
    returning count`;
  return row.count <= limit;
}

/** Clears a key (e.g. after a successful sign-in). */
export async function resetLimit(key: string) {
  const sql = await getDb();
  await sql`delete from rate_limits where key = ${key}`;
}

/** The caller's IP address as seen by Vercel / the proxy. */
export function clientIp(h: Headers) {
  return (h.get("x-forwarded-for") ?? "").split(",")[0].trim() || h.get("x-real-ip") || "unknown";
}
