// Admin dashboard overview, and a signed-in (non-admin) user opening the admin panel gets the
// admin sign-in instead of being sent back to their own page. Read-only: creates nothing.
//
//   PUPPETEER=<path to puppeteer-core> BROWSER=<path to msedge.exe> node --env-file=.env.local tests/admin-dashboard.e2e.mjs
import postgres from "postgres";
import { SignJWT } from "jose";

const BASE = process.env.BASE_URL ?? "http://localhost:3000";
const { default: puppeteer } = await import(process.env.PUPPETEER ?? "puppeteer-core");
const sql = postgres(process.env.DATABASE_URL, { max: 1, onnotice() {} });
const secret = new TextEncoder().encode(process.env.SESSION_SECRET);
const token = (id, email) => new SignJWT({ email }).setProtectedHeader({ alg: "HS256" }).setSubject(id).setIssuedAt().setExpirationTime("15m").sign(secret);

let failures = 0;
const check = (ok, name) => {
  console.log(`${ok ? "PASS" : "FAIL"}  ${name}`);
  if (!ok) failures++;
};
const browser = await puppeteer.launch({ executablePath: process.env.BROWSER, headless: true, args: ["--no-sandbox"] });
async function as(id, email) {
  const ctx = await browser.createBrowserContext();
  await ctx.setCookie({ name: "ih_session", value: await token(id, email), url: BASE });
  const page = await ctx.newPage();
  page.setDefaultTimeout(180_000);
  return page;
}
const text = (page) => page.evaluate(() => document.body.innerText);

try {
  const [admin] = await sql`select id, email from admins where role = 'admin' and org_role in ('owner','admin') limit 1`;
  const ap = await as(admin.id, admin.email);
  await ap.goto(`${BASE}/admin`, { waitUntil: "networkidle0", timeout: 180_000 });
  await ap.waitForSelector("[data-overview]");
  const stats = await ap.$$eval("[data-stat]", (els) => els.map((e) => e.getAttribute("data-stat")));
  check(stats.length === 5, "Overview shows 5 summary cards");
  check(stats.includes("Travellers") && stats.includes("Expiring in 90 days"), "Travellers and expiring cards present");
  const t = await text(ap);
  check(/Licence/.test(t), "Licence status shown");
  const [{ n }] = await sql`select count(*)::int as n from profiles where organization_id = (select organization_id from admins where id = ${admin.id})`;
  const shown = await ap.$eval('[data-stat="Travellers"]', (e) => e.innerText);
  check(shown.includes(String(n)), "Traveller count matches the database");

  const [user] = await sql`select id, email from admins where role <> 'admin' limit 1`;
  if (!user) console.log("SKIP  no user account to test the admin-panel redirect");
  else {
    const up = await as(user.id, user.email);
    await up.goto(`${BASE}/admin`, { waitUntil: "networkidle0", timeout: 180_000 });
    check(new URL(up.url()).pathname === "/login", "User opening /admin lands on the sign-in page");
    const ut = await text(up);
    check(/not an admin account/.test(ut), "Sign-in page explains the account is not an admin");
    check((await up.$("input[name=password]")) !== null, "Sign-in form shown to switch account");
    await up.goto(`${BASE}/login`, { waitUntil: "networkidle0", timeout: 180_000 });
    await up.waitForFunction(() => location.pathname !== "/login", { timeout: 60_000 }).catch(() => {});
    console.log("  landed on", new URL(up.url()).pathname);
    check(new URL(up.url()).pathname === "/account", "Plain /login still takes a signed-in user to their page");
  }
} catch (e) {
  console.log("FAIL ", e.message);
  failures++;
} finally {
  await browser.close();
  await sql.end();
}
console.log(failures ? `${failures} check(s) failed` : "All checks passed");
process.exit(failures ? 1 : 0);
