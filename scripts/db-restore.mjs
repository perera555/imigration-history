// Restores a full backup made by scripts/db-backup.mjs into an EMPTY database (no tables, or tables without
// rows). The tables are created by the Prisma migrations, the same way as the live database. Refuses to touch a
// database that has data.
//
//   node scripts/db-restore.mjs --url <empty database url> --file <backup.jsonl.gz>
import postgres from "postgres";
import { createReadStream } from "node:fs";
import { createGunzip } from "node:zlib";
import { createInterface } from "node:readline";
import { spawnSync } from "node:child_process";
import { fileURLToPath, pathToFileURL } from "node:url";

const projectDir = fileURLToPath(new URL("..", import.meta.url));

/** Runs the Prisma CLI against `url` (not DATABASE_URL). Prints its output only when it fails. */
function prisma(url, args) {
  // One command string (the arguments are fixed words from this file), run through the shell so npx.cmd works on Windows.
  const r = spawnSync(`npx --no-install prisma ${args.join(" ")}`, {
    cwd: projectDir,
    shell: true,
    env: { ...process.env, PRISMA_URL: url }, // prisma.config.ts prefers PRISMA_URL over DATABASE_URL
    encoding: "utf8",
  });
  if (r.status !== 0) {
    process.stderr.write(`${r.stdout ?? ""}${r.stderr ?? ""}`);
    throw new Error(`prisma ${args.join(" ")} failed (exit ${r.status}).`);
  }
}

/**
 * Gives an empty database the app's current tables: every Prisma migration (0_baseline is the original
 * schema). The migrations seed starter rows (default organisation, plans, licence): restoreInto replaces them
 * with the backup's rows when the backup has those tables, and keeps them for an older backup made before
 * Prisma (the same result as migrating that database). Refuses if any table already has rows.
 */
export async function prepareEmptyDatabase(sql, url) {
  for (const t of await listTables(sql)) {
    const [{ n }] = await sql`select count(*)::int as n from ${sql(t)}`;
    if (n > 0) throw new Error(`Refusing to restore: table ${t} already has rows.`);
  }
  // Tables made by the old lib/schema.mjs (before Prisma): the baseline migration is already in place.
  const [{ legacy }] = await sql`select to_regclass('public.profiles') is not null and to_regclass('public._prisma_migrations') is null as legacy`;
  if (legacy) prisma(url, ["migrate", "resolve", "--applied", "0_baseline"]);
  prisma(url, ["migrate", "deploy"]);
}

export async function listTables(sql) {
  const rows = await sql`select table_name from information_schema.tables
    where table_schema = 'public' and table_type = 'BASE TABLE' order by table_name`;
  return rows.map((r) => r.table_name ?? r.tableName);
}

/**
 * Order-independent checksum per table: count + md5 of the sorted row texts. With `columns` ({ table: [names] }),
 * only those columns count, so a copy whose schema has newer, empty columns still compares equal.
 */
export async function tableChecksums(sql, tables, columns) {
  const out = {};
  for (const t of tables) {
    const keep = columns?.[t];
    const row = keep
      ? `coalesce((select jsonb_object_agg(e.key, e.value) from jsonb_each(to_jsonb(x)) e where e.key = any($1::text[])), '{}'::jsonb)`
      : "to_jsonb(x)";
    const [r] = await sql.unsafe(
      `select count(*)::int as n, coalesce(md5(string_agg(h, '' order by h)), '') as h
       from (select md5(${row}::text) as h from "${t.replace(/"/g, '""')}" x) s`,
      keep ? [keep] : [],
    );
    out[t] = `${r.n}:${r.h}`;
  }
  return out;
}

/** { table: [column names] } from a backup header's column list. */
export function columnsByTable(headerColumns) {
  const out = {};
  for (const c of headerColumns ?? []) (out[c.tableName ?? c.table_name] ??= []).push(c.columnName ?? c.column_name);
  return out;
}

const q = (name) => `"${String(name).replace(/"/g, '""')}"`;

/**
 * Inserts every row of the backup file into a database just made by prepareEmptyDatabase. Tables of the backup
 * that hold only the migrations' starter rows are emptied first. Only the backup's own columns are written, so
 * columns added since (an older backup) get their defaults. All in one transaction.
 */
export async function restoreInto(sql, file) {
  let header = null;
  let columns = {};
  await sql.begin(async (tx) => {
    await tx`set local session_replication_role = replica`; // FK / triggers off during load (superuser)
    // Opened only now, right before reading: lines read while nothing is iterating yet would be lost.
    const lines = createInterface({ input: createReadStream(file).pipe(createGunzip()), crlfDelay: Infinity });
    for await (const line of lines) {
      if (!line) continue;
      if (!header) {
        header = JSON.parse(line);
        if (header.backup !== "immigration-history-full") throw new Error("Not a full backup file.");
        // Tables in the backup that the app's schema doesn't make (e.g. a host's sample table): re-created from the
        // backup's column list, so nothing is lost.
        const existing = new Set(await listTables(tx));
        for (const t of header.tables.filter((t) => !existing.has(t))) {
          const cols = (header.columns ?? []).filter((c) => (c.tableName ?? c.table_name) === t);
          if (!cols.length) throw new Error(`Backup has table ${t} but no column list for it.`);
          await tx.unsafe(`create table ${q(t)} (${cols.map((c) => `${q(c.columnName ?? c.column_name)} ${c.type}`).join(", ")})`);
        }
        // Columns in the backup that the current schema no longer creates (kept, never lost).
        for (const c of header.columns ?? []) {
          await tx.unsafe(`alter table "${c.tableName ?? c.table_name}" add column if not exists "${c.columnName ?? c.column_name}" ${c.type}`);
        }
        // The backup's own rows replace the starter rows the migrations put in these tables.
        const seeded = [];
        for (const t of header.tables) {
          const [{ n }] = await tx`select count(*)::int as n from ${tx(t)}`;
          if (n > 0) seeded.push(t);
        }
        if (seeded.length) await tx.unsafe(`truncate ${seeded.map(q).join(", ")} restart identity cascade`);
        columns = columnsByTable(header.columns);
        continue;
      }
      // Row JSON is passed as text; jsonb_populate_record turns it back into exact column values.
      const at = line.indexOf(',"row":');
      const table = JSON.parse(line.slice(9, at));
      const row = line.slice(at + 7, -1);
      const cols = columns[table]?.map(q).join(", ");
      await tx.unsafe(
        cols
          ? `insert into ${q(table)} (${cols}) select ${cols} from jsonb_populate_record(null::${q(table)}, $1::text::jsonb)`
          : `insert into ${q(table)} select * from jsonb_populate_record(null::${q(table)}, $1::text::jsonb)`,
        [row],
      );
    }
  });
  return header;
}

if (import.meta.url === pathToFileURL(process.argv[1]).href) {
  const arg = (n) => process.argv[process.argv.indexOf(n) + 1];
  if (!process.argv.includes("--url") || !process.argv.includes("--file")) {
    console.error("Usage: node scripts/db-restore.mjs --url <empty database url> --file <backup.jsonl.gz>");
    process.exit(1);
  }
  const sql = postgres(arg("--url"), { max: 1, onnotice: () => {} });
  await prepareEmptyDatabase(sql, arg("--url"));
  const header = await restoreInto(sql, arg("--file"));
  const now = await tableChecksums(sql, header.tables);
  const bad = header.tables.filter((t) => Number(now[t].split(":")[0]) !== header.counts[t]);
  console.log(bad.length ? `Row counts differ for: ${bad.join(", ")}` : `Restored ${header.tables.length} tables; row counts match the backup.`);
  await sql.end();
}
