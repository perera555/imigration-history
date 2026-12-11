// End-to-end test of branches in a real browser against a running app: plan without branches is refused;
// Business Starter allows exactly 1; staff are assigned to a branch; another organisation's branch can't be
// used; an employee without "settings.manage" can't open the page. Throwaway organisations, removed after.
//
//   PUPPETEER=<path to puppeteer-core> BROWSER=<path to msedge.exe> node --env-file=.env.local tests/branches.e2e.mjs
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
const owner = `test-br-o-${tag}@example.com`;
const employee = `test-br-e-${tag}@example.com`;
const password = `Pw-${tag}-secure`;
const browser = await puppeteer.launch({ executablePath: process.env.BROWSER, headless: true });
const orgs = [];
const text = (p) => p.evaluate(() => document.body.innerText);
const settle = () => new Promise((r) => setTimeout(r, 1500));
async function login(page, email) {
  await page.goto(`${BASE}/login`, { waitUntil: "networkidle0" });
  await page.type("input[name=email]", email);
  await page.type("input[name=password]", password);
  await Promise.all([page.waitForNetworkIdle({ idleTime: 800 }).catch(() => {}), page.click("form button[type=submit]")]);
  await settle();
}
async function addBranch(page, name) {
  await page.$eval("input[name=name]", (el) => (el.value = ""));
  await page.type("input[name=name]", name);
  await page.click("form button[type=submit]");
  await page.waitForFunction(() => /added|allows|part of/.test(document.body.innerText), { timeout: 15000 }).catch(() => {});
  await settle();
}

try {
  for (const n of ["A", "B"]) {
    const [o] = await sql`insert into organizations (name, slug, kind) values (${`Test Br ${n} ${tag}`}, ${`br-${n.toLowerCase()}-${tag}`}, 'business') returning id`;
    orgs.push(o.id);
  }
  const [a, b] = orgs;
  const [other] = await sql`insert into branches (organization_id, name) values (${b}, 'Other org branch') returning id`;
  const [ownerRow] = await sql`insert into admins (email, name, password_hash, role, organization_id, org_role) values (${owner}, 'Owner', ${await hash(password)}, 'admin', ${a}, 'owner') returning id`;
  const [emp] = await sql`insert into admins (email, name, password_hash, role, organization_id, org_role, permissions) values (${employee}, 'Emp', ${await hash(password)}, 'admin', ${a}, 'employee', ${["customers.read"]}) returning id`;

  const ctx = await browser.createBrowserContext();
  const page = await ctx.newPage();
  await login(page, owner);
  await page.goto(`${BASE}/admin/branches`, { waitUntil: "networkidle0" });
  check((await text(page)).includes("Branches are part of the Business"), "free plan: branches not offered");
  check(!(await page.$("input[name=name]")), "free plan: no add form");

  const key = randomBytes(12).toString("hex");
  await sql`insert into licences (key_hash, key_hint, plan_code, organization_id, status, starts_at)
            values (${createHash("sha256").update(key).digest("hex")}, ${"T" + tag.slice(-4)}, 'business_starter', ${a}, 'active', now() - interval '1 hour')`;
  await page.goto(`${BASE}/admin/branches`, { waitUntil: "networkidle0" });
  const t1 = await text(page);
  check(t1.includes("0 of 1 branches"), "business starter: 0 of 1 shown");
  if (!t1.includes("0 of 1")) console.log(t1.slice(0, 600));
  await addBranch(page, "Colombo " + tag);
  check((await text(page)).includes("added"), "branch added");
  await page.goto(`${BASE}/admin/branches`, { waitUntil: "networkidle0" });
  await addBranch(page, "Kandy " + tag);
  check((await text(page)).includes("allows 1 branches"), "second branch refused by the plan limit");
  const rows = await sql`select id, name from branches where organization_id = ${a}`;
  check(rows.length === 1 && rows[0].name === "Colombo " + tag, "only one branch stored");

  await page.goto(`${BASE}/admin/branches`, { waitUntil: "networkidle0" });
  await page.select(`[data-account="${employee}"] select`, rows[0].id);
  await settle();
  const [e1] = await sql`select branch_id from admins where id = ${emp.id}`;
  check(e1.branch_id === rows[0].id, "employee assigned to the branch");
  await page.reload({ waitUntil: "networkidle0" });
  check((await page.$eval(`[data-branch="Colombo ${tag}"] td:nth-child(2)`, (el) => el.textContent)) === "1", "branch shows 1 staff");

  // Forged request: another organisation's branch id must be ignored.
  await page.evaluate((id) => {
    const sel = document.querySelector(`select[aria-label=Branch]`);
    sel.add(new Option("x", id));
    sel.value = id;
    sel.form.requestSubmit();
  }, other.id);
  await settle();
  const [o1] = await sql`select branch_id from admins where id = ${ownerRow.id}`;
  check(o1.branch_id === null, "another organisation's branch can't be assigned");
  // Customers in branches: assign a traveller, then filter the list by branch.
  const [pa] = await sql`insert into profiles (full_name, organization_id) values (${"Br Alice " + tag}, ${a}) returning id`;
  await sql`insert into profiles (full_name, organization_id) values (${"Br Bob " + tag}, ${a})`;
  await page.goto(`${BASE}/admin`, { waitUntil: "networkidle0" });
  await page.select(`[data-profile="Br Alice ${tag}"] select`, rows[0].id);
  await settle();
  const [pa1] = await sql`select branch_id from profiles where id = ${pa.id}`;
  check(pa1.branch_id === rows[0].id, "traveller assigned to the branch");
  await page.goto(`${BASE}/admin?branch=${rows[0].id}`, { waitUntil: "networkidle0" });
  const tb = await text(page);
  check(tb.includes("Br Alice " + tag) && !tb.includes("Br Bob " + tag), "branch filter shows only that branch");
  await page.goto(`${BASE}/admin?branch=none`, { waitUntil: "networkidle0" });
  const tn = await text(page);
  check(tn.includes("Br Bob " + tag) && !tn.includes("Br Alice " + tag), "'No branch' filter works");
  await ctx.close();

  const ctx2 = await browser.createBrowserContext();
  const p2 = await ctx2.newPage();
  await login(p2, employee);
  await p2.goto(`${BASE}/admin/branches`, { waitUntil: "networkidle0" });
  check(!p2.url().includes("/admin/branches"), "employee without settings.manage is sent away");
  await ctx2.close();

  // Removing the branch keeps the staff account.
  await sql`delete from branches where id = ${rows[0].id}`;
  const [e2] = await sql`select id, branch_id from admins where id = ${emp.id}`;
  check(e2 && e2.branch_id === null, "removing a branch keeps its staff");
} catch (e) {
  console.error(e);
  failures++;
} finally {
  await browser.close();
  await sql`delete from rate_limits where key like ${"%" + tag + "%"}`;
  for (const id of orgs) {
    await sql`delete from profiles where organization_id = ${id}`;
    await sql`delete from licences where organization_id = ${id}`;
    await sql`delete from audit_logs where organization_id = ${id}`;
    await sql`delete from admins where organization_id = ${id}`;
    await sql`delete from organizations where id = ${id}`;
  }
  await sql.end();
}
console.log(failures ? `\n${failures} check(s) failed` : "\nAll branch checks passed");
process.exit(failures ? 1 : 0);
