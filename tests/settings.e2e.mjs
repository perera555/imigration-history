// End-to-end test of organisation settings and branding, in a real browser against a running app:
// the owner saves name, display name, colour and logo, sees the badge on the admin panel; a scripted SVG is
// refused; an employee without "settings.manage" cannot open the page. Throwaway organisation, removed after.
//
//   PUPPETEER=<path to puppeteer-core> BROWSER=<path to msedge.exe> node --env-file=.env.local tests/settings.e2e.mjs
import postgres from "postgres";
import { randomBytes, scrypt } from "node:crypto";
import { promisify } from "node:util";
import { writeFileSync, mkdtempSync } from "node:fs";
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
const owner = `test-set-o-${tag}@example.com`;
const employee = `test-set-e-${tag}@example.com`;
const password = `Pw-${tag}-secure`;
const dir = mkdtempSync(join(tmpdir(), "ih-set-"));
const png = join(dir, "logo.png");
writeFileSync(png, Buffer.from("iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNkYPhfDwAChwGA60e6kgAAAABJRU5ErkJggg==", "base64"));
const evil = join(dir, "evil.svg");
writeFileSync(evil, '<svg xmlns="http://www.w3.org/2000/svg"><script>alert(1)</script></svg>');

const browser = await puppeteer.launch({ executablePath: process.env.BROWSER, headless: true });
let orgId = null;
const text = (p) => p.evaluate(() => document.body.innerText);
const settle = () => new Promise((r) => setTimeout(r, 1200));
async function login(page, email) {
  await page.goto(`${BASE}/login`, { waitUntil: "networkidle0" });
  await page.type("input[name=email]", email);
  await page.type("input[name=password]", password);
  await Promise.all([page.waitForNetworkIdle({ idleTime: 800 }).catch(() => {}), page.click("form button[type=submit]")]);
  await settle();
}

try {
  const [org] = await sql`insert into organizations (name, slug, kind) values (${"Test Set " + tag}, ${"set-" + tag}, 'business') returning id`;
  orgId = org.id;
  await sql`insert into admins (email, name, password_hash, role, organization_id, org_role) values (${owner}, 'Owner', ${await hash(password)}, 'admin', ${org.id}, 'owner')`;
  await sql`insert into admins (email, name, password_hash, role, organization_id, org_role, permissions) values (${employee}, 'Emp', ${await hash(password)}, 'admin', ${org.id}, 'employee', ${["customers.read"]})`;

  const ctx = await browser.createBrowserContext();
  const page = await ctx.newPage();
  await login(page, owner);
  await page.goto(`${BASE}/admin`, { waitUntil: "networkidle0" });
  check(await page.$('a[href="/admin/settings"]'), "owner sees the Settings link");

  await page.goto(`${BASE}/admin/settings`, { waitUntil: "networkidle0" });
  check((await text(page)).includes("Settings & branding"), "owner can open settings");
  await page.$eval("input[name=name]", (el) => (el.value = ""));
  await page.type("input[name=name]", "Acme Visas " + tag);
  await page.type("input[name=displayName]", "Acme " + tag);
  await page.$eval("input[name=primaryColor]", (el) => (el.value = "#aa3300"));
  await (await page.$("input[name=logo]")).uploadFile(png);
  await page.click("form button[type=submit]");
  await page.waitForFunction(() => document.body.innerText.includes("Settings saved"), { timeout: 15000 }).catch(() => {});
  check((await text(page)).includes("Settings saved"), "settings save");
  const [saved] = await sql`select name, branding from organizations where id = ${orgId}`;
  check(saved.name === "Acme Visas " + tag, "name stored");
  check(saved.branding.displayName === "Acme " + tag && saved.branding.primaryColor === "#aa3300", "display name and colour stored");
  check(String(saved.branding.logoUrl).startsWith("data:image/png;base64,"), "logo stored");

  await page.goto(`${BASE}/admin`, { waitUntil: "networkidle0" });
  check((await text(page)).includes("Acme " + tag), "admin panel shows the organisation's name");
  check(await page.$('img[src^="data:image/png"]'), "admin panel shows the logo");

  await page.goto(`${BASE}/admin/settings`, { waitUntil: "networkidle0" });
  await (await page.$("input[name=logo]")).uploadFile(evil);
  await page.click("form button[type=submit]");
  await page.waitForFunction(() => document.body.innerText.includes("contains scripts"), { timeout: 15000 }).catch(() => {});
  check((await text(page)).includes("contains scripts"), "scripted SVG refused");
  const [after] = await sql`select branding from organizations where id = ${orgId}`;
  check(String(after.branding.logoUrl).startsWith("data:image/png"), "logo unchanged after refusal");
  await ctx.close();

  const ctx2 = await browser.createBrowserContext();
  const p2 = await ctx2.newPage();
  await login(p2, employee);
  await p2.goto(`${BASE}/admin`, { waitUntil: "networkidle0" });
  check(!(await p2.$('a[href="/admin/settings"]')), "employee does not see Settings");
  await p2.goto(`${BASE}/admin/settings`, { waitUntil: "networkidle0" });
  check(!p2.url().includes("/admin/settings"), "employee is sent away from settings");
  await ctx2.close();
} catch (e) {
  console.error(e);
  failures++;
} finally {
  await browser.close();
  await sql`delete from rate_limits where key like ${"%" + tag + "%"}`;
  if (orgId) {
    await sql`delete from audit_logs where organization_id = ${orgId}`;
    await sql`delete from admins where organization_id = ${orgId}`;
    await sql`delete from organizations where id = ${orgId}`;
  }
  await sql.end();
}
console.log(failures ? `\n${failures} check(s) failed` : "\nAll settings checks passed");
process.exit(failures ? 1 : 0);
