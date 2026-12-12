// End-to-end test of API keys against a running app: the Enterprise owner creates a key in the browser (shown
// once, only a hash stored), the key reads only its own organisation's travellers, scopes are enforced, a
// revoked key or a lapsed plan gets refused. Throwaway organisations, removed after.
//
//   PUPPETEER=<path to puppeteer-core> BROWSER=<path to msedge.exe> node --env-file=.env.local tests/api-keys.e2e.mjs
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
const owner = `test-api-o-${tag}@example.com`;
const password = `Pw-${tag}-secure`;
const browser = await puppeteer.launch({ executablePath: process.env.BROWSER, headless: true });
const orgs = [];
const text = (p) => p.evaluate(() => document.body.innerText);
const api = (key, path = "/api/v1/travellers") => fetch(BASE + path, { headers: key ? { authorization: `Bearer ${key}` } : {} });

try {
  for (const n of ["A", "B"]) {
    const [o] = await sql`insert into organizations (name, slug, kind) values (${`Test Api ${n} ${tag}`}, ${`api-${n.toLowerCase()}-${tag}`}, 'business') returning id`;
    orgs.push(o.id);
  }
  const [a, b] = orgs;
  await sql`insert into admins (email, name, password_hash, role, organization_id, org_role) values (${owner}, 'Owner', ${await hash(password)}, 'admin', ${a}, 'owner')`;
  await sql`insert into profiles (full_name, organization_id) values (${"Api Alice " + tag}, ${a})`;
  await sql`insert into profiles (full_name, organization_id) values (${"Api Other " + tag}, ${b})`;

  const page = await browser.newPage();
  page.setDefaultTimeout(180000);
  await page.goto(`${BASE}/login`, { waitUntil: "networkidle0" });
  await page.type("input[name=email]", owner);
  await page.type("input[name=password]", password);
  await Promise.all([page.waitForNetworkIdle({ idleTime: 800 }).catch(() => {}), page.click("form button[type=submit]")]);
  await new Promise((r) => setTimeout(r, 1000));

  await page.goto(`${BASE}/admin/api-keys`, { waitUntil: "networkidle0" });
  const t0 = await text(page);
  check(t0.includes("part of the Enterprise plan"), "free plan: API keys not offered");

  await sql`insert into licences (key_hash, key_hint, plan_code, organization_id, status, starts_at)
            values (${createHash("sha256").update(randomBytes(12)).digest("hex")}, ${"T" + tag.slice(-4)}, 'enterprise', ${a}, 'active', now() - interval '1 hour')`;
  await page.goto(`${BASE}/admin/api-keys`, { waitUntil: "networkidle0" });
  await page.type("input[name=name]", "CRM " + tag);
  await page.click("form button[type=submit]");
  await page.waitForSelector("[data-new-key]", { timeout: 20000 }).catch(() => {});
  const key = await page.$eval("[data-new-key]", (el) => el.textContent.trim()).catch(() => "");
  check(/^ihk_/.test(key), "key shown once after creating");
  const [row] = await sql`select key_hash, scopes from api_keys where organization_id = ${a}`;
  check(row && row.key_hash === createHash("sha256").update(key).digest("hex") && !JSON.stringify(row).includes(key), "only the key's hash is stored");
  check(row && row.scopes.length === 1 && row.scopes[0] === "customers.read", "default scope is read travellers");

  check((await api(null)).status === 401, "no key: 401");
  check((await api("ihk_" + "x".repeat(32))).status === 401, "wrong key: 401");
  const ok = await api(key);
  const body = await ok.json();
  const names = (body.travellers ?? []).map((t) => t.fullName);
  check(ok.status === 200 && names.includes("Api Alice " + tag), "key lists own travellers");
  check(!names.includes("Api Other " + tag), "never another organisation's travellers");
  check(!JSON.stringify(body).match(/passport|photo/i), "no passport numbers or photos in the API");
  const [used] = await sql`select last_used_at from api_keys where organization_id = ${a}`;
  check(used.last_used_at !== null, "last used time recorded");

  await sql`update licences set status = 'suspended' where organization_id = ${a}`;
  check((await api(key)).status === 403, "plan without API access: 403");
  await sql`update licences set status = 'active' where organization_id = ${a}`;

  await sql`update api_keys set scopes = ${["reports.read"]} where organization_id = ${a}`;
  check((await api(key)).status === 403, "key without customers.read scope: 403");
  await sql`update api_keys set scopes = ${["customers.read"]} where organization_id = ${a}`;

  await page.goto(`${BASE}/admin/api-keys`, { waitUntil: "networkidle0" });
  page.on("dialog", (d) => d.accept());
  await page.click(`[data-key="CRM ${tag}"] button`);
  let rev = {};
  for (let i = 0; i < 60 && !rev.revoked_at; i++) {
    await new Promise((r) => setTimeout(r, 1000));
    [rev] = await sql`select revoked_at from api_keys where organization_id = ${a}`;
  }
  check(rev.revoked_at !== null, "key revoked from the page");
  check((await api(key)).status === 401, "revoked key: 401");
} catch (e) {
  console.error(e);
  failures++;
} finally {
  await browser.close();
  await sql`delete from rate_limits where key like ${"%" + tag + "%"}`;
  for (const id of orgs) {
    await sql`delete from api_keys where organization_id = ${id}`;
    await sql`delete from profiles where organization_id = ${id}`;
    await sql`delete from licences where organization_id = ${id}`;
    await sql`delete from audit_logs where organization_id = ${id}`;
    await sql`delete from admins where organization_id = ${id}`;
    await sql`delete from organizations where id = ${id}`;
  }
  await sql.end();
}
console.log(failures ? `\n${failures} check(s) failed` : "\nAll API key checks passed");
process.exit(failures ? 1 : 0);
