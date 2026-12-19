// Full, lossless backup of every table in the database named by DATABASE_URL (or --url),
// written as gzip JSON lines outside the repository, then VERIFIED by restoring it into a
// scratch database and comparing every table's checksum.
//
//   node --env-file-if-exists=.env.local scripts/db-backup.mjs [--out <folder>] [--no-verify]
//
// Read-only on the source database. The scratch database "<name>_backup_verify" is created
// on the same server for the check and dropped afterwards (skip with --no-verify, e.g. on
// Neon where you may not want an extra database; verify the file locally instead with
// scripts/db-restore.mjs --verify-only).
import postgres from "postgres";
import { createWriteStream, mkdirSync } from "node:fs";
import { createGzip } from "node:zlib";
import { createHash } from "node:crypto";
import path from "node:path";
import { once } from "node:events";
import { restoreInto, tableChecksums, listTables, prepareEmptyDatabase, columnsByTable } from "./db-restore.mjs";

const arg = (name) => {
  const i = process.argv.indexOf(name);
  return i > 0 ? process.argv[i + 1] : undefined;
};
const url = arg("--url") ?? process.env.DATABASE_URL;
if (!url) throw new Error("DATABASE_URL is not set.");
// --out, else BACKUP_DIR, else private-files/Database backups inside the project (git-ignored).
const outDir = path.resolve(arg("--out") ?? (process.env.BACKUP_DIR || path.join(process.cwd(), "private-files", "Database backups")));
mkdirSync(outDir, { recursive: true });

const sql = postgres(url, { max: 1, onnotice: () => {} });
const stamp = new Date().toISOString().replace(/[:.]/g, "-");
const file = path.join(outDir, `db-${stamp}.jsonl.gz`);

// One snapshot for everything below (tables, rows, checksums): rows the app writes meanwhile (e.g. audit log
// entries) are in neither the file nor the checksums, so the verification compares like with like.
let tables, columns, counts, source, sourceColumns;
const fileHash = createHash("sha256");
const gz = createGzip();
const out = createWriteStream(file);
gz.pipe(out);
const write = async (line) => {
  if (!gz.write(line + "\n")) await once(gz, "drain");
};
await sql.begin("isolation level repeatable read read only", async (tx) => {
  tables = await listTables(tx);
  // Exact column types (format_type), so a restore can re-create columns the current schema no longer makes.
  columns = await tx`select c.relname as table_name, a.attname as column_name, format_type(a.atttypid, a.atttypmod) as type, a.attnotnull as not_null
    from pg_attribute a join pg_class c on c.oid = a.attrelid join pg_namespace n on n.oid = c.relnamespace
    where n.nspname = 'public' and c.relkind = 'r' and a.attnum > 0 and not a.attisdropped order by c.relname, a.attnum`;
  counts = {};
  for (const t of tables) counts[t] = Number((await tx`select count(*)::int as n from ${tx(t)}`)[0].n);

  await write(JSON.stringify({ backup: "immigration-history-full", version: 1, exportedAt: new Date().toISOString(), tables, counts, columns }));
  for (const t of tables) {
    // to_jsonb keeps every value exactly (dates, timestamps, numerics; bytea as \x hex text).
    for await (const rows of tx`select to_jsonb(x)::text as j from ${tx(t)} x`.cursor(20)) {
      for (const r of rows) {
        const line = `{"table":${JSON.stringify(t)},"row":${r.j}}`;
        fileHash.update(line);
        await write(line);
      }
    }
  }
  // Checksums over the source's own columns, so the copy (built from the newest migrations) compares fairly.
  sourceColumns = columnsByTable(columns);
  source = await tableChecksums(tx, tables, sourceColumns);
});
gz.end();
await once(out, "finish");
await sql.end();
console.log(`Backup written: ${file}`);
console.log(`Tables: ${tables.length}, rows: ${Object.values(counts).reduce((a, b) => a + b, 0)}, sha256: ${fileHash.digest("hex").slice(0, 16)}…`);

if (process.argv.includes("--no-verify")) process.exit(0);

// Verify: restore into a scratch database and compare per-table checksums with the source.
const u = new URL(url);
const scratchName = `${u.pathname.slice(1) || "postgres"}_backup_verify`;
const admin = postgres(url, { max: 1, onnotice: () => {} });
await admin.unsafe(`drop database if exists "${scratchName}"`);
// Same encoding as the source (the default template), so checksums compare the same bytes.
await admin.unsafe(`create database "${scratchName}"`);
await admin.end();
u.pathname = `/${scratchName}`;
const scratch = postgres(u.toString(), { max: 1, onnotice: () => {} });
try {
  await prepareEmptyDatabase(scratch, u.toString());
  await restoreInto(scratch, file);
  const copy = await tableChecksums(scratch, tables, sourceColumns);
  const bad = tables.filter((t) => source[t] !== copy[t]);
  if (bad.length) {
    console.error(`VERIFY FAILED for: ${bad.join(", ")}`);
    process.exitCode = 1;
  } else console.log(`VERIFIED: all ${tables.length} tables restored identically (row counts and checksums match).`);
} finally {
  await scratch.end();
  const cleanup = postgres(url, { max: 1, onnotice: () => {} });
  await cleanup.unsafe(`drop database if exists "${scratchName}"`);
  await cleanup.end();
}
