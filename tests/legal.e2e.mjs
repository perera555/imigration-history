// End-to-end test of legal documents in a real browser against a running app: the public page shows the
// template; the super-admin publishes a version that must be accepted; a user is asked to accept it, accepts,
// and the acceptance is stored with the version. Throwaway accounts; published test versions are removed after.
//
//   PUPPETEER=<path to puppeteer-core> BROWSER=<path to msedge.exe> node --env-file=.env.local tests/legal.e2e.mjs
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
const sup = `test-leg-s-${tag}@example.com`;
const user = `test-leg-u-${tag}@example.com`;
const password = `Pw-${tag}-secure`;
const startedAt = new Date();
const browser = await puppeteer.launch({ executablePath: process.env.BROWSER, headless: true });
let orgId = null;
const text = (p) => p.evaluate(() => document.body.innerText);
async function login(page, email) {
  await page.goto(`${BASE}/login`, { waitUntil: "networkidle0" });
  await page.type("input[name=email]", email);
  await page.type("input[name=password]", password);
  await Promise.all([page.waitForNetworkIdle({ idleTime: 800 }).catch(() => {}), page.click("form button[type=submit]")]);
  await new Promise((r) => setTimeout(r, 1000));
}

try {
  const [existing] = await sql`select count(*)::int as n from legal_documents where kind = 'privacy'`;
  const [o] = await sql`insert into organizations (name, slug, kind) values (${"Test Leg " + tag}, ${"leg-" + tag}, 'business') returning id`;
  orgId = o.id;
  await sql`insert into admins (email, name, password_hash, role, organization_id, org_role, is_super_admin) values (${sup}, 'Sup', ${await hash(password)}, 'admin', ${orgId}, 'owner', true)`;
  const [u] = await sql`insert into admins (email, name, password_hash, role, organization_id, org_role) values (${user}, 'User', ${await hash(password)}, 'admin', ${orgId}, 'admin') returning id`;

  const anon = await browser.newPage();
  anon.setDefaultTimeout(180000);
  await anon.goto(`${BASE}/legal/privacy`, { waitUntil: "networkidle0" });
  const pub = await text(anon);
  check(pub.includes("Privacy Policy") && (existing.n > 0 || pub.includes("Template")), "public privacy page shown without signing in");
  check((await anon.goto(`${BASE}/legal/nonsense`)).status() === 404, "unknown legal page: 404");

  const ctx = await browser.createBrowserContext();
  const page = await ctx.newPage();
  page.setDefaultTimeout(180000);
  await login(page, sup);
  await page.goto(`${BASE}/platform/legal`, { waitUntil: "networkidle0" });
  const form = '[data-legal-form="privacy"]';
  await page.$eval(`${form} input[name=title]`, (el, t) => (el.value = t), "Privacy Policy " + tag);
  await page.click(`${form} input[name=requiresAcceptance]`);
  await page.click(`${form} button[type=submit]`);
  await page.waitForFunction(() => document.body.innerText.includes("published"), { timeout: 60000 }).catch(() => {});
  const [doc] = await sql`select id, version, requires_acceptance from legal_documents where title = ${"Privacy Policy " + tag}`;
  check(doc && doc.requires_acceptance && doc.version === existing.n + 1, "new version published (versions kept)");
  await ctx.close();

  const ctx2 = await browser.createBrowserContext();
  const p2 = await ctx2.newPage();
  p2.setDefaultTimeout(180000);
  await login(p2, user);
  await p2.goto(`${BASE}/admin`, { waitUntil: "networkidle0" });
  check(await p2.$("[data-legal-banner]"), "user is asked to accept the new version");
  await p2.click("[data-legal-banner] button");
  let acc = [];
  for (let i = 0; i < 60 && !acc.length; i++) {
    await new Promise((r) => setTimeout(r, 1000));
    acc = await sql`select ip from legal_acceptances where document_id = ${doc.id} and account_id = ${u.id}`;
  }
  check(acc.length === 1, "acceptance stored for this version");
  await p2.goto(`${BASE}/admin`, { waitUntil: "networkidle0" });
  check(!(await p2.$("[data-legal-banner]")), "banner gone after accepting");
  await p2.goto(`${BASE}/legal/privacy`, { waitUntil: "networkidle0" });
  check((await text(p2)).includes(`Version ${doc.version}`), "public page shows the published version");
  await ctx2.close();
} catch (e) {
  console.error(e);
  failures++;
} finally {
  await browser.close();
  await sql`delete from legal_documents where title like ${"%" + tag} and created_at >= ${startedAt}`;
  await sql`delete from rate_limits where key like ${"%" + tag + "%"}`;
  if (orgId) {
    await sql`delete from audit_logs where organization_id = ${orgId} or actor_email like ${"%" + tag + "%"}`;
    await sql`delete from admins where organization_id = ${orgId}`;
    await sql`delete from organizations where id = ${orgId}`;
  }
  await sql.end();
}
console.log(failures ? `\n${failures} check(s) failed` : "\nAll legal checks passed");
process.exit(failures ? 1 : 0);
