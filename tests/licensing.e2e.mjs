// End-to-end licensing test in a real browser (Edge / Chrome via puppeteer-core) against a running app.
// Super-admin creates an organisation and a licence key on /platform; the new organisation's owner
// activates the key on /admin/licence; device limits, suspension (read-only) and resume are checked.
// Everything created is removed at the end. Prints only pass / fail lines (no personal data).
//
//   PUPPETEER=<path to puppeteer-core> BROWSER=<path to msedge.exe> node --env-file=.env.local tests/licensing.e2e.mjs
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
const startedAt = new Date();
const tag = Date.now().toString(36);
const ownerEmail = `test-owner-${tag}@example.com`;
const orgName = `Test Agency ${tag}`;

const browser = await puppeteer.launch({ executablePath: process.env.BROWSER, headless: true, args: ["--no-sandbox"] });
const created = { org: null, licences: [] };
async function as(id, email) {
  const ctx = await browser.createBrowserContext();
  await ctx.setCookie({ name: "ih_session", value: await token(id, email), url: BASE });
  const page = await ctx.newPage();
  page.setDefaultTimeout(60_000);
  return page;
}
const text = (page) => page.evaluate(() => document.body.innerText);
async function submit(page, formSelector) {
  await Promise.all([page.waitForNetworkIdle({ idleTime: 800 }).catch(() => {}), page.$eval(`${formSelector} button[type=submit]`, (b) => b.click())]);
}

try {
  const [superA] = await sql`select id, email from admins where is_super_admin limit 1`;

  // ---- super-admin: platform page, create organisation
  const sp = await as(superA.id, superA.email);
  await sp.goto(`${BASE}/platform`, { waitUntil: "networkidle0" });
  check((await text(sp)).includes("Platform & licences"), "Super-admin: /platform opens");
  const orgForm = "form:has(input[name=ownerEmail])";
  await sp.type(`${orgForm} input[name=name]`, orgName);
  await sp.type(`${orgForm} input[name=ownerEmail]`, ownerEmail);
  await sp.type(`${orgForm} input[name=password]`, `Pw-${tag}-long1`);
  await submit(sp, orgForm);
  await sp.waitForFunction((n) => document.body.innerText.includes(`Organisation "${n}" created`), {}, orgName);
  const [org] = await sql`select id from organizations where name = ${orgName}`;
  created.org = org?.id;
  check(!!org, "Super-admin: organisation created");
  const [owner] = await sql`select id, email, org_role, organization_id from admins where email = ${ownerEmail}`;
  check(owner?.org_role === "owner" && owner.organization_id === org.id, "New organisation has its owner account");

  // ---- super-admin: create an unassigned Business Starter key (1 month)
  const licForm = "form:has(select[name=planCode])";
  await sp.select(`${licForm} select[name=planCode]`, "business_starter");
  await sp.$eval(`${licForm} input[name=months]`, (i) => (i.value = "1"));
  await submit(sp, licForm);
  await sp.waitForSelector("code.select-all");
  const key = await sp.$eval("code.select-all", (c) => c.textContent.trim());
  check(/^IH-[0-9A-Z]{5}(-[0-9A-Z]{5}){3}$/.test(key), "Super-admin: licence key shown once");
  const [stored] = await sql`select id, key_hash, status from licences where key_hint = ${key.slice(-5)} order by created_at desc limit 1`;
  if (stored) created.licences.push(stored.id);
  check(stored?.status === "unused" && !stored.key_hash.includes(key), "Key stored only as a hash, status unused");

  // ---- new owner: Free plan, then activates the key
  const op = await as(owner.id, owner.email);
  await op.goto(`${BASE}/admin/licence`, { waitUntil: "networkidle0" });
  check((await text(op)).includes("You're on the Free plan"), "Owner: starts on the Free plan");
  await op.type("form:has(input[name=key]) input[name=key]", key.toLowerCase().replace(/-/g, " "));
  await submit(op, "form:has(input[name=key])");
  await op.waitForFunction(() => document.body.innerText.includes("Licence activated"));
  await op.goto(`${BASE}/admin/licence`, { waitUntil: "networkidle0" });
  check((await text(op)).includes("Business Starter"), "Owner: key activated (typed in lower case with spaces)");
  const [again] = await sql`select status, organization_id from licences where id = ${stored.id}`;
  check(again.status === "active" && again.organization_id === org.id, "Licence is active for the organisation");

  // ---- the same key can't be used by another organisation (the original one)
  const ap = await as(superA.id, superA.email);
  await ap.goto(`${BASE}/admin/licence`, { waitUntil: "networkidle0" });
  await ap.type("form:has(input[name=key]) input[name=key]", key);
  await submit(ap, "form:has(input[name=key])");
  await ap.waitForFunction(() => document.body.innerText.includes("not valid or is already in use"));
  check(true, "A used key is refused for another organisation");

  // ---- device limit (1 place): second device is refused, removing the first frees it
  await sql`update licences set max_devices = 1 where id = ${stored.id}`;
  const callCheck = (id) =>
    op.evaluate(async (deviceId) => (await fetch("/api/licence/check", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ deviceId, deviceName: "Test", platform: "browser" }) })).json(), id);
  const d1 = `dev-a-${tag}-0000000000`;
  const d2 = `dev-b-${tag}-0000000000`;
  check((await callCheck(d1)).allowed === true, "Device 1 registered");
  check((await callCheck(d1)).allowed === true, "Device 1 again: still allowed (same place)");
  const second = await callCheck(d2);
  check(second.allowed === false && /devices/.test(second.message), "Device 2 refused: no free place");
  await sql`update licence_activations set revoked_at = now() where licence_id = ${stored.id}`;
  check((await callCheck(d2)).allowed === true, "After removing a device, device 2 is allowed");

  // ---- suspension makes the organisation read-only (data kept); resume restores
  await sp.goto(`${BASE}/platform/licences/${stored.id}`, { waitUntil: "networkidle0" });
  sp.once("dialog", (d) => d.accept());
  await submit(sp, "form:has(input[name=reason])");
  const [susp] = await sql`select status from licences where id = ${stored.id}`;
  check(susp.status === "suspended", "Super-admin: licence suspended");
  const ro = await callCheck(d2);
  check(ro.readOnly === true && ro.state === "suspended", "Suspended licence: organisation is read-only");
  await op.goto(`${BASE}/admin/admins`, { waitUntil: "networkidle0" });
  await op.type("form:has(select[name=role]) input[name=name]", "Test person");
  await op.type("form:has(select[name=role]) input[name=email]", `test-user-${tag}@example.com`);
  await op.type("form:has(select[name=role]) input[name=password]", `Pw-${tag}-long2`);
  await submit(op, "form:has(select[name=role])");
  await op.waitForFunction(() => /licence is suspended/i.test(document.body.innerText));
  check(true, "Read-only: adding an account is refused with the licence message");
  await sp.goto(`${BASE}/platform/licences/${stored.id}`, { waitUntil: "networkidle0" });
  sp.once("dialog", (d) => d.accept());
  await Promise.all([
    sp.waitForNetworkIdle({ idleTime: 800 }).catch(() => {}),
    sp.$$eval("button", (bs) => bs.find((b) => b.textContent.trim() === "Resume").click()),
  ]);
  check((await sql`select status from licences where id = ${stored.id}`)[0].status === "active", "Super-admin: licence resumed");
  const events = (await sql`select type from licence_events where licence_id = ${stored.id} order by created_at`).map((e) => e.type);
  check(["created", "activated", "device_added", "suspended", "resumed"].every((t) => events.includes(t)), "Licence history recorded");

  // ---- the new owner is not a super-admin
  await op.goto(`${BASE}/platform`, { waitUntil: "networkidle0" });
  check(!(await text(op)).includes("Platform & licences") || op.url().endsWith("/admin"), "Owner of another organisation can't open /platform");

  // ---- the original organisation is unchanged
  await ap.goto(`${BASE}/admin/licence`, { waitUntil: "networkidle0" });
  check((await text(ap)).includes("Enterprise") && (await text(ap)).includes("Never expires"), "Original organisation: Enterprise, never expires");
} catch (error) {
  failures++;
  console.log("FAIL  test stopped:", error.message.split("\n")[0]);
} finally {
  await browser.close();
  if (created.licences.length) await sql`delete from licences where id in ${sql(created.licences)}`;
  if (created.org) {
    await sql`delete from audit_logs where organization_id = ${created.org}`;
    await sql`delete from profiles where organization_id = ${created.org}`;
    await sql`delete from admins where organization_id = ${created.org}`;
    await sql`delete from organizations where id = ${created.org}`;
  }
  await sql`delete from audit_logs where actor_email = ${ownerEmail}`;
  // Test browsers register themselves as devices on the original organisation's licence too.
  await sql`delete from licence_activations where first_seen >= ${startedAt}`;
  await sql`delete from licence_events where type = 'device_added' and created_at >= ${startedAt}`;
  await sql.end();
}
console.log(failures ? `\n${failures} check(s) FAILED` : "\nAll licensing checks passed.");
process.exit(failures ? 1 : 0);
