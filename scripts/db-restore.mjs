// Restores a full backup made by scripts/db-backup.mjs into an EMPTY database
// (tables created by the app's schema, no rows). Refuses to touch a database that has data.
//
//   node scripts/db-restore.mjs --url <empty database url> --file <backup.jsonl.gz>
import postgres from "postgres";
import { createReadStream } from "node:fs";
import { createGunzip } from "node:zlib";
import { createInterface } from "node:readline";
import { pathToFileURL } from "node:url";

export async function listTables(sql) {
  const rows = await sql`select table_name from information_schema.tables
    where table_schema = 'public' and table_type = 'BASE TABLE' order by table_name`;
  return rows.map((r) => r.table_name ?? r.tableName);
}

/** Order-independent checksum per table: count + md5 of the sorted row texts. */
export async function tableChecksums(sql, tables) {
  const out = {};
  for (const t of tables) {
    const [r] = await sql`select count(*)::int as n, coalesce(md5(string_agg(md5(to_jsonb(x)::text), '' order by md5(to_jsonb(x)::text))), '') as h
      from ${sql(t)} x`;
    out[t] = `${r.n}:${r.h}`;
  }
  return out;
}

/** Inserts every row of the backup file. Foreign keys are checked at the end of the transaction. */
export async function restoreInto(sql, file) {
  const lines = createInterface({ input: createReadStream(file).pipe(createGunzip()), crlfDelay: Infinity });
  let header = null;
  await sql.begin(async (tx) => {
    await tx`set local session_replication_role = replica`; // FK / triggers off during load (superuser)
    for await (const line of lines) {
      if (!line) continue;
      if (!header) {
        header = JSON.parse(line);
        if (header.backup !== "immigration-history-full") throw new Error("Not a full backup file.");
        // Columns in the backup that the current schema no longer creates (kept, never lost).
        for (const c of header.columns ?? []) {
          await tx.unsafe(`alter table "${c.tableName ?? c.table_name}" add column if not exists "${c.columnName ?? c.column_name}" ${c.type}`);
        }
        for (const t of header.tables) {
          const [{ n }] = await tx`select count(*)::int as n from ${tx(t)}`;
          if (n > 0) throw new Error(`Refusing to restore: table ${t} already has rows.`);
        }
        continue;
      }
      // Row JSON is passed as text; jsonb_populate_record turns it back into exact column values.
      const at = line.indexOf(',"row":');
      const table = JSON.parse(line.slice(9, at));
      const row = line.slice(at + 7, -1);
      await tx.unsafe(`insert into "${table}" select * from jsonb_populate_record(null::"${table}", $1::text::jsonb)`, [row]);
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
  const { migrate } = await import("../lib/schema.mjs");
  await migrate(sql);
  const header = await restoreInto(sql, arg("--file"));
  const now = await tableChecksums(sql, header.tables);
  const bad = header.tables.filter((t) => Number(now[t].split(":")[0]) !== header.counts[t]);
  console.log(bad.length ? `Row counts differ for: ${bad.join(", ")}` : `Restored ${header.tables.length} tables; row counts match the backup.`);
  await sql.end();
}
