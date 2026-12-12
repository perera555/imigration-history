// End-to-end test of device data in a real browser: /install shows the guide and how many records are saved
// on this device; "Remove saved records" clears them; signing out clears them automatically (shared devices).
// The saved records are put into the cache directly (the offline helper only runs in production builds).
//
//   PUPPETEER=<path to puppeteer-core> BROWSER=<path to msedge.exe> node --env-file=.env.local tests/device-data.e2e.mjs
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
const email = `test-dev-${tag}@example.com`;
const password = `Pw-${tag}-secure`;
const browser = await puppeteer.launch({ executablePath: process.env.BROWSER, headless: true });
let orgId = null;
const seed = (page) =>
  page.evaluate(async () => {
    const c = await caches.open("ih-pages-v3");
    await c.put("/profiles/test-a", new Response("saved a"));
    await c.put("/profiles/test-b", new Response("saved b"));
    const a = await caches.open("ih-assets-v3");
    await a.put("/icons/test.png", new Response("icon"));
  });
const saved = (page) => page.evaluate(async () => (await caches.has("ih-pages-v3")) ? (await (await caches.open("ih-pages-v3")).keys()).length : 0);

try {
  const [o] = await sql`insert into organizations (name, slug, kind) values (${"Test Dev " + tag}, ${"dev-" + tag}, 'business') returning id`;
  orgId = o.id;
  await sql`insert into admins (email, name, password_hash, role, organization_id, org_role) values (${email}, 'Dev', ${await hash(password)}, 'admin', ${orgId}, 'owner')`;

  const page = await browser.newPage();
  page.setDefaultTimeout(180000);
  await page.goto(`${BASE}/install`, { waitUntil: "networkidle0" });
  check((await page.evaluate(() => document.body.innerText)).includes("Add to Home Screen"), "install guide shown");
  await seed(page);
  await page.reload({ waitUntil: "networkidle0" });
  await page.waitForFunction(() => document.querySelector("[data-saved-count]")?.dataset.savedCount !== "");
  // The real offline helper (production) may have saved pages of its own too, so count at least the 2 seeded.
  const shown = Number(await page.$eval("[data-saved-count]", (el) => el.dataset.savedCount));
  check(shown >= 2 && shown === (await saved(page)), `shows the saved records on this device (${shown})`);
  await page.click("[data-clear-saved]");
  await page.waitForFunction(() => /Removed \d+ saved/.test(document.body.innerText), { timeout: 30000 });
  check((await saved(page)) === 0, "button removes saved records");
  check(await page.evaluate(() => caches.has("ih-assets-v3")), "app files are kept");

  await page.goto(`${BASE}/login`, { waitUntil: "networkidle0" });
  await page.type("input[name=email]", email);
  await page.type("input[name=password]", password);
  await Promise.all([page.waitForNetworkIdle({ idleTime: 800 }).catch(() => {}), page.click("form button[type=submit]")]);
  await page.goto(`${BASE}/admin`, { waitUntil: "networkidle0" });
  await seed(page);
  check((await saved(page)) >= 2, "records saved while signed in");
  await Promise.all([page.waitForNavigation({ waitUntil: "networkidle0" }).catch(() => {}), page.click('form button.btn-danger')]);
  await page.waitForFunction(() => document.documentElement.dataset.savedCleared === "1", { timeout: 60000 }).catch(() => {});
  check(page.url().includes("/login") && !page.url().includes("signedout"), "signed out (address cleaned up)");
  check((await saved(page)) === 0, "signing out removes saved records from the device");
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
console.log(failures ? `\n${failures} check(s) failed` : "\nAll device data checks passed");
process.exit(failures ? 1 : 0);
