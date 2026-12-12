// End-to-end check of the Travel insights section on a traveller's page: expiry alerts, timeline by year and
// countries visited. Uses a throwaway organisation and traveller, removed after.
//
//   PUPPETEER=<path to puppeteer-core> BROWSER=<path to msedge.exe> node --env-file=.env.local tests/insights.e2e.mjs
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
const owner = `test-ins-${tag}@example.com`;
const password = `Pw-${tag}-secure`;
const browser = await puppeteer.launch({ executablePath: process.env.BROWSER, headless: true });
let orgId = null;

try {
  const [o] = await sql`insert into organizations (name, slug, kind) values (${"Test Ins " + tag}, ${"ins-" + tag}, 'business') returning id`;
  orgId = o.id;
  await sql`insert into admins (email, name, password_hash, role, organization_id, org_role) values (${owner}, 'Owner', ${await hash(password)}, 'admin', ${orgId}, 'owner')`;
  const [p] = await sql`insert into profiles (full_name, organization_id, passport_expiry_date) values (${"Ins Person " + tag}, ${orgId}, current_date + 40) returning id`;
  await sql`insert into trips (profile_id, country_code, departure_date) values (${p.id}, 'JP', '2023-01-10'), (${p.id}, 'FR', '2023-05-01'), (${p.id}, 'JP', '2024-03-01')`;
  await sql`insert into visas (profile_id, country_code, visa_type, expiry_date) values (${p.id}, 'GB', 'Visitor', current_date - 5)`;

  const page = await browser.newPage();
  page.setDefaultTimeout(180000);
  await page.goto(`${BASE}/login`, { waitUntil: "networkidle0" });
  await page.type("input[name=email]", owner);
  await page.type("input[name=password]", password);
  await Promise.all([page.waitForNetworkIdle({ idleTime: 800 }).catch(() => {}), page.click("form button[type=submit]")]);
  await new Promise((r) => setTimeout(r, 1000));
  await page.goto(`${BASE}/profiles/${p.id}`, { waitUntil: "networkidle0" });

  const alerts = await page.$eval("[data-alerts]", (el) => el.innerText).catch(() => "");
  check(/Passport.*expires on .*\(in 40 days\)/.test(alerts), "passport expiring in 40 days flagged");
  check(/Visa GB \(Visitor\) expired on/.test(alerts), "expired visa flagged");
  const timeline = await page.$eval("[data-timeline]", (el) => el.innerText).catch(() => "");
  check(/2023\s+2/.test(timeline) && /2024\s+1/.test(timeline), "timeline: 2 trips in 2023, 1 in 2024");
  const countries = await page.$eval("[data-countries]", (el) => el.innerText).catch(() => "");
  check(/Japan\s+×2/.test(countries) && /France\s+×1/.test(countries), "countries visited with counts");
} catch (e) {
  console.error(e);
  failures++;
} finally {
  await browser.close();
  await sql`delete from rate_limits where key like ${"%" + tag + "%"}`;
  if (orgId) {
    await sql`delete from profiles where organization_id = ${orgId}`;
    await sql`delete from audit_logs where organization_id = ${orgId}`;
    await sql`delete from admins where organization_id = ${orgId}`;
    await sql`delete from organizations where id = ${orgId}`;
  }
  await sql.end();
}
console.log(failures ? `\n${failures} check(s) failed` : "\nAll insights checks passed");
process.exit(failures ? 1 : 0);
