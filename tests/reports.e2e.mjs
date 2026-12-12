// End-to-end test of business reports in a real browser against a running app: totals, expiring documents,
// top countries; another organisation's records are never counted; an employee without "reports.read" is
// sent away. Throwaway organisations, removed after.
//
//   PUPPETEER=<path to puppeteer-core> BROWSER=<path to msedge.exe> node --env-file=.env.local tests/reports.e2e.mjs
import postgres from "postgres";
import { randomBytes, scrypt } from "node:crypto";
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
const owner = `test-rep-o-${tag}@example.com`;
const employee = `test-rep-e-${tag}@example.com`;
const password = `Pw-${tag}-secure`;
const browser = await puppeteer.launch({ executablePath: process.env.BROWSER, headless: true });
const orgs = [];
const text = (p) => p.evaluate(() => document.body.innerText);
const stat = (p, label) => p.$eval(`[data-stat="${label}"]`, (el) => Number(el.textContent));
async function login(page, email) {
  await page.goto(`${BASE}/login`, { waitUntil: "networkidle0" });
  await page.type("input[name=email]", email);
  await page.type("input[name=password]", password);
  await Promise.all([page.waitForNetworkIdle({ idleTime: 800 }).catch(() => {}), page.click("form button[type=submit]")]);
  await new Promise((r) => setTimeout(r, 1000));
}

try {
  for (const n of ["A", "B"]) {
    const [o] = await sql`insert into organizations (name, slug, kind) values (${`Test Rep ${n} ${tag}`}, ${`rep-${n.toLowerCase()}-${tag}`}, 'business') returning id`;
    orgs.push(o.id);
  }
  const [a, b] = orgs;
  await sql`insert into admins (email, name, password_hash, role, organization_id, org_role) values (${owner}, 'Owner', ${await hash(password)}, 'admin', ${a}, 'owner')`;
  await sql`insert into admins (email, name, password_hash, role, organization_id, org_role, permissions) values (${employee}, 'Emp', ${await hash(password)}, 'admin', ${a}, 'employee', ${["customers.read"]})`;
  const [p1] = await sql`insert into profiles (full_name, organization_id, passport_expiry_date) values (${"Rep Alice " + tag}, ${a}, current_date + 30) returning id`;
  const [p2] = await sql`insert into profiles (full_name, organization_id) values (${"Rep Bob " + tag}, ${a}) returning id`;
  const [pb] = await sql`insert into profiles (full_name, organization_id, passport_expiry_date) values (${"Rep Other " + tag}, ${b}, current_date + 10) returning id`;
  await sql`insert into trips (profile_id, country_code, departure_date) values (${p1.id}, 'JP', current_date), (${p1.id}, 'JP', current_date - 40), (${p2.id}, 'FR', current_date)`;
  await sql`insert into trips (profile_id, country_code, departure_date) values (${pb.id}, 'US', current_date), (${pb.id}, 'US', current_date)`;
  await sql`insert into visas (profile_id, country_code, visa_type, expiry_date) values (${p2.id}, 'GB', 'Visitor', current_date + 60), (${p2.id}, 'AU', 'Visitor', current_date + 400)`;

  const ctx = await browser.createBrowserContext();
  const page = await ctx.newPage();
  await login(page, owner);
  await page.goto(`${BASE}/admin`, { waitUntil: "networkidle0" });
  check(await page.$('a[href="/admin/reports"]'), "owner sees the Reports link");
  await page.goto(`${BASE}/admin/reports`, { waitUntil: "networkidle0" });
  check((await stat(page, "Customers")) === 2, "customers counted (own organisation only)");
  check((await stat(page, "Trips")) === 3, "trips counted (own organisation only)");
  check((await stat(page, "Visas")) === 2, "visas counted");
  check((await stat(page, "Countries")) === 2, "countries counted");
  const t = await text(page);
  check(t.includes("Rep Alice " + tag) && t.includes("Passport"), "expiring passport listed");
  check(t.includes("Visa GB Visitor") && !t.includes("Visa AU"), "only visas expiring within 90 days listed");
  check(!t.includes("Rep Other " + tag), "other organisation's customer never shown");
  check(t.includes("Japan") && !t.includes("United States"), "top countries from own organisation only");
  // Branch filter: Alice in a branch, Bob without.
  const [br] = await sql`insert into branches (organization_id, name) values (${a}, ${"Rep Branch " + tag}) returning id`;
  await sql`update profiles set branch_id = ${br.id} where id = ${p1.id}`;
  await page.goto(`${BASE}/admin/reports?branch=${br.id}`, { waitUntil: "networkidle0" });
  check((await stat(page, "Customers")) === 1 && (await stat(page, "Trips")) === 2 && (await stat(page, "Visas")) === 0, "branch filter: only that branch's figures");
  check(!(await text(page)).includes("Visa GB"), "branch filter: other travellers' visas hidden");
  await page.goto(`${BASE}/admin/reports?branch=none`, { waitUntil: "networkidle0" });
  check((await stat(page, "Customers")) === 1 && (await stat(page, "Trips")) === 1 && (await stat(page, "Visas")) === 2, "'No branch' filter figures");
  const [bOther] = await sql`insert into branches (organization_id, name) values (${b}, ${"Other " + tag}) returning id`;
  await sql`update profiles set branch_id = ${bOther.id} where id = ${pb.id}`;
  await page.goto(`${BASE}/admin/reports?branch=${bOther.id}`, { waitUntil: "networkidle0" });
  check((await stat(page, "Customers")) === 0 && (await stat(page, "Trips")) === 0, "another organisation's branch shows nothing");
  await ctx.close();

  const ctx2 = await browser.createBrowserContext();
  const p = await ctx2.newPage();
  await login(p, employee);
  await p.goto(`${BASE}/admin`, { waitUntil: "networkidle0" });
  check(!(await p.$('a[href="/admin/reports"]')), "employee without reports.read sees no link");
  await p.goto(`${BASE}/admin/reports`, { waitUntil: "networkidle0" });
  check(!p.url().includes("/admin/reports"), "employee without reports.read is sent away");
  await sql`update admins set permissions = ${["customers.read", "reports.read"]} where email = ${employee}`;
  await p.goto(`${BASE}/admin/reports`, { waitUntil: "networkidle0" });
  check(p.url().includes("/admin/reports") && (await stat(p, "Customers")) === 2, "employee with reports.read can view reports");
  await ctx2.close();
} catch (e) {
  console.error(e);
  failures++;
} finally {
  await browser.close();
  await sql`delete from rate_limits where key like ${"%" + tag + "%"}`;
  for (const id of orgs) {
    await sql`delete from profiles where organization_id = ${id}`;
    await sql`delete from branches where organization_id = ${id}`;
    await sql`delete from audit_logs where organization_id = ${id}`;
    await sql`delete from admins where organization_id = ${id}`;
    await sql`delete from organizations where id = ${id}`;
  }
  await sql.end();
}
console.log(failures ? `\n${failures} check(s) failed` : "\nAll report checks passed");
process.exit(failures ? 1 : 0);
