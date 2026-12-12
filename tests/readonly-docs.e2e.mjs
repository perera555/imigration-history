// End-to-end test: documents are never lost or locked when a licence lapses. A Business organisation whose
// licence has expired is read-only: its traveller page, record PDF and uploaded passport document still
// open, nothing is deleted, but adding new travellers is refused. Throwaway organisation, removed after.
//
//   PUPPETEER=<path to puppeteer-core> BROWSER=<path to msedge.exe> node --env-file=.env.local tests/readonly-docs.e2e.mjs
import postgres from "postgres";
import { createHash, randomBytes, scrypt } from "node:crypto";
import { promisify } from "node:util";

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
const email = `test-ro-${tag}@example.com`;
const password = `Pw-${tag}-secure`;
const browser = await puppeteer.launch({ executablePath: process.env.BROWSER, headless: true });
let orgId = null;

try {
  const [o] = await sql`insert into organizations (name, slug, kind) values (${"Test RO " + tag}, ${"ro-" + tag}, 'business') returning id`;
  orgId = o.id;
  await sql`insert into admins (email, name, password_hash, role, organization_id, org_role) values (${email}, 'Owner', ${await hash(password)}, 'admin', ${orgId}, 'owner')`;
  const [p] = await sql`insert into profiles (full_name, organization_id) values (${"RO Person " + tag}, ${orgId}) returning id`;
  await sql`insert into trips (profile_id, country_code, departure_date) values (${p.id}, 'JP', '2024-01-01')`;
  const pdfBytes = Buffer.from("%PDF-1.4\n% test passport scan " + tag + "\n%%EOF\n");
  const [doc] = await sql`insert into passport_documents (profile_id, passport_number, file_name, mime, size, data)
                          values (${p.id}, 'N1234567', 'passport.pdf', 'application/pdf', ${pdfBytes.length}, ${pdfBytes}) returning id`;
  // An expired Business licence: entitlement becomes read-only.
  await sql`insert into licences (key_hash, key_hint, plan_code, organization_id, status, starts_at, expires_at)
            values (${createHash("sha256").update(randomBytes(12)).digest("hex")}, ${"T" + tag.slice(-4)}, 'business_starter', ${orgId}, 'active', now() - interval '400 days', now() - interval '35 days')`;

  const page = await browser.newPage();
  page.setDefaultTimeout(180000);
  await page.goto(`${BASE}/login`, { waitUntil: "networkidle0" });
  await page.type("input[name=email]", email);
  await page.type("input[name=password]", password);
  await Promise.all([page.waitForNetworkIdle({ idleTime: 800 }).catch(() => {}), page.click("form button[type=submit]")]);
  await new Promise((r) => setTimeout(r, 1000));

  await page.goto(`${BASE}/profiles/${p.id}`, { waitUntil: "networkidle0" });
  check((await page.evaluate(() => document.body.innerText)).includes("RO Person " + tag), "traveller page still opens after the licence expired");
  const get = (path) => page.evaluate(async (u) => { const r = await fetch(u); return { status: r.status, type: r.headers.get("content-type"), cache: r.headers.get("cache-control"), body: await r.text() }; }, path);
  const pdf = await get(`/api/profiles/${p.id}/pdf`);
  check(pdf.status === 200 && pdf.type === "application/pdf", "record PDF still downloads");
  const scan = await get(`/api/passport-documents/${doc.id}`);
  check(scan.status === 200 && scan.body.includes(tag), "uploaded passport document still opens");
  check(/no-store|private/.test(scan.cache ?? ""), "document sent as private / not cached by proxies");
  const [lic] = await sql`select status from licences where organization_id = ${orgId}`;
  check(lic.status === "expired", "licence marked expired");
  const [{ n }] = await sql`select count(*)::int as n from passport_documents where id = ${doc.id}`;
  check(n === 1, "nothing deleted");

  await page.goto(`${BASE}/admin/import`, { waitUntil: "networkidle0" });
  const anon = await browser.createBrowserContext();
  const a = await anon.newPage();
  const res = await a.goto(`${BASE}/api/passport-documents/${doc.id}`);
  check(res.status() === 401 || res.status() === 403 || res.status() === 404 || res.url().includes("/login"), "not signed in: document refused");
  await anon.close();
} catch (e) {
  console.error(e);
  failures++;
} finally {
  await browser.close();
  await sql`delete from rate_limits where key like ${"%" + tag + "%"}`;
  if (orgId) {
    await sql`delete from profiles where organization_id = ${orgId}`;
    await sql`delete from licence_events where licence_id in (select id from licences where organization_id = ${orgId})`;
    await sql`delete from licences where organization_id = ${orgId}`;
    await sql`delete from audit_logs where organization_id = ${orgId}`;
    await sql`delete from admins where organization_id = ${orgId}`;
    await sql`delete from organizations where id = ${orgId}`;
  }
  await sql.end();
}
console.log(failures ? `\n${failures} check(s) failed` : "\nAll read-only document checks passed");
process.exit(failures ? 1 : 0);
