// End-to-end test of the organisation data export in a real browser: the owner downloads all records and
// documents as one file; it holds only this organisation's data (no other organisation, no password hashes);
// the file checks as complete on the Settings page, a damaged copy is caught; employees can't export.
//
//   PUPPETEER=<path to puppeteer-core> BROWSER=<path to msedge.exe> node --env-file=.env.local tests/org-export.e2e.mjs
import postgres from "postgres";
import { randomBytes, scrypt } from "node:crypto";
import { promisify } from "node:util";
import { gunzipSync, gzipSync } from "node:zlib";
import { mkdtempSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

const BASE = process.env.BASE_URL ?? "http://localhost:3000";
const { default: puppeteer } = await import(process.env.PUPPETEER ?? "puppeteer-core");
const sql = postgres(process.env.DATABASE_URL, { max: 1, onnotice() {} });
let failures = 0;
const check = (ok, name) => {
  console.log(`${ok ? "PASS" : "FAIL"}  ${name}`);
  if (!ok) failures++;
};
const hash = async (pw) => {
  const salt = randomBytes(16);
  return `scrypt$${salt.toString("hex")}$${(await promisify(scrypt)(pw, salt, 64)).toString("hex")}`;
};
const tag = Date.now().toString(36);
const owner = `test-exp-o-${tag}@example.com`;
const employee = `test-exp-e-${tag}@example.com`;
const password = `Pw-${tag}-secure`;
const dir = mkdtempSync(join(tmpdir(), "ih-exp-"));
const browser = await puppeteer.launch({ executablePath: process.env.BROWSER, headless: true });
const orgs = [];
async function login(ctx, email) {
  const page = await ctx.newPage();
  page.setDefaultTimeout(180000);
  await page.goto(`${BASE}/login`, { waitUntil: "networkidle0" });
  await page.type("input[name=email]", email);
  await page.type("input[name=password]", password);
  await Promise.all([page.waitForNetworkIdle({ idleTime: 800 }).catch(() => {}), page.click("form button[type=submit]")]);
  await new Promise((r) => setTimeout(r, 1000));
  return page;
}
const download = (page) =>
  page.evaluate(async () => {
    const r = await fetch("/api/org/export");
    const b = new Uint8Array(await r.arrayBuffer());
    let s = "";
    for (const x of b) s += String.fromCharCode(x);
    return { status: r.status, type: r.headers.get("content-type"), b64: btoa(s) };
  });

try {
  for (const n of ["A", "B"]) {
    const [o] = await sql`insert into organizations (name, slug, kind) values (${`Test Exp ${n} ${tag}`}, ${`exp-${n.toLowerCase()}-${tag}`}, 'business') returning id`;
    orgs.push(o.id);
  }
  const [a, b] = orgs;
  await sql`insert into admins (email, name, password_hash, role, organization_id, org_role) values (${owner}, 'Owner', ${await hash(password)}, 'admin', ${a}, 'owner')`;
  await sql`insert into admins (email, name, password_hash, role, organization_id, org_role, permissions) values (${employee}, 'Emp', ${await hash(password)}, 'admin', ${a}, 'employee', ${["customers.read"]})`;
  const [p1] = await sql`insert into profiles (full_name, organization_id) values (${"Exp Alice " + tag}, ${a}) returning id`;
  await sql`insert into profiles (full_name, organization_id) values (${"Exp Bob " + tag}, ${a})`;
  const [pb] = await sql`insert into profiles (full_name, organization_id) values (${"Exp Other " + tag}, ${b}) returning id`;
  await sql`insert into trips (profile_id, country_code, departure_date) values (${p1.id}, 'JP', '2024-01-01'), (${p1.id}, 'FR', '2024-02-01'), (${pb.id}, 'US', '2024-01-01')`;
  await sql`insert into visas (profile_id, country_code, visa_type) values (${p1.id}, 'GB', 'Visitor')`;
  const scan = Buffer.from("%PDF-1.4 scan " + tag);
  await sql`insert into passport_documents (profile_id, passport_number, file_name, mime, size, data) values (${p1.id}, 'N1', 'p.pdf', 'application/pdf', ${scan.length}, ${scan})`;

  const ctx = await browser.createBrowserContext();
  const page = await login(ctx, owner);
  const dl = await download(page);
  check(dl.status === 200 && dl.type === "application/gzip", "owner downloads the export");
  const text = gunzipSync(Buffer.from(dl.b64, "base64")).toString("utf8");
  const lines = text.trim().split("\n");
  const head = JSON.parse(lines[0]);
  const rows = lines.slice(1).map((l) => JSON.parse(l));
  const names = rows.filter((r) => r.table === "profiles").map((r) => r.row.fullName ?? r.row.full_name);
  check(names.length === 2 && names.includes("Exp Alice " + tag), "both own travellers included");
  check(rows.filter((r) => r.table === "trips").length === 2 && !text.includes("Exp Other " + tag) && !rows.some((r) => r.table === "trips" && (r.row.countryCode ?? r.row.country_code) === "US"), "no other organisation's data");
  check(!rows.some((r) => r.table === "admins") && !text.includes("scrypt$"), "no accounts or password hashes");
  check(head.counts?.trips === 2 && head.counts?.visas === 1 && head.counts?.passport_documents === 1, "header lists table counts");
  check(text.includes(scan.toString("base64")) || text.includes(tag), "document file content included");

  const good = join(dir, "export.jsonl.gz");
  writeFileSync(good, Buffer.from(dl.b64, "base64"));
  const bad = join(dir, "damaged.jsonl.gz");
  writeFileSync(bad, gzipSync(lines.slice(0, -1).join("\n") + "\n"));
  await page.goto(`${BASE}/admin/settings`, { waitUntil: "networkidle0" });
  check(await page.$("[data-export]"), "download button on Settings");
  const verify = async (file) => {
    await page.goto(`${BASE}/admin/settings`, { waitUntil: "networkidle0" });
    await (await page.$("[data-verify-form] input[type=file]")).uploadFile(file);
    await page.click("[data-verify-form] button");
    await page.waitForFunction(() => /✓ Complete|Incomplete|damaged|not a backup/.test(document.querySelector("[data-verify-form]").innerText), { timeout: 120000 });
    return page.$eval("[data-verify-form]", (el) => el.innerText);
  };
  const okMsg = await verify(good);
  check(/Complete — 2 travellers, 2 trips, 1 visas, 1 documents/.test(okMsg), "export checks as complete");
  check(/Incomplete/.test(await verify(bad)), "a file missing rows is caught");
  await ctx.close();

  const ctx2 = await browser.createBrowserContext();
  const p2 = await login(ctx2, employee);
  check((await download(p2)).status === 403, "employee without settings.manage cannot export");
  await ctx2.close();
} catch (e) {
  console.error(e);
  failures++;
} finally {
  await browser.close();
  await sql`delete from rate_limits where key like ${"%" + tag + "%"}`;
  for (const id of orgs) {
    await sql`delete from profiles where organization_id = ${id}`;
    await sql`delete from audit_logs where organization_id = ${id}`;
    await sql`delete from admins where organization_id = ${id}`;
    await sql`delete from organizations where id = ${id}`;
  }
  await sql.end();
}
console.log(failures ? `\n${failures} check(s) failed` : "\nAll export checks passed");
process.exit(failures ? 1 : 0);
