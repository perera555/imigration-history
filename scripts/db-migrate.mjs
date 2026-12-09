// Applies Prisma migrations safely to the database in DATABASE_URL:
//  1. makes a full backup first (verified by a test restore) unless --skip-backup,
//  2. on a database created by the old lib/schema.mjs, marks the baseline migration as already applied
//     (its tables exist; nothing is re-created or dropped),
//  3. runs `prisma migrate deploy` (only applies migrations not yet applied).
//
//   node --env-file-if-exists=.env.local scripts/db-migrate.mjs [--skip-backup] [--no-verify]
import postgres from "postgres";
import { spawnSync } from "node:child_process";

const url = process.env.DATABASE_URL;
if (!url) throw new Error("DATABASE_URL is not set.");
const run = (cmd, args) => {
  const r = spawnSync(cmd, args, { stdio: "inherit", shell: process.platform === "win32", env: process.env });
  if (r.status !== 0) throw new Error(`${cmd} ${args.join(" ")} failed (exit ${r.status}).`);
};

if (!process.argv.includes("--skip-backup")) {
  run(process.execPath, ["scripts/db-backup.mjs", ...(process.argv.includes("--no-verify") ? ["--no-verify"] : [])]);
}

const sql = postgres(url, { max: 1, onnotice: () => {} });
const [{ existing }] = await sql`select to_regclass('public.profiles') is not null as existing`;
const [{ tracked }] = await sql`select to_regclass('public._prisma_migrations') is not null as tracked`;
const baselined = tracked ? (await sql`select 1 from _prisma_migrations where migration_name = '0_baseline'`).length > 0 : false;
await sql.end();

if (existing && !baselined) {
  console.log("Existing database: marking 0_baseline as applied (its tables already exist).");
  run("npx", ["--no-install", "prisma", "migrate", "resolve", "--applied", "0_baseline"]);
}
run("npx", ["--no-install", "prisma", "migrate", "deploy"]);
console.log("Migrations applied.");
