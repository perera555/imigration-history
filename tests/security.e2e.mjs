// End-to-end security test in a real browser against a running app: lockout after wrong passwords,
// two-step sign-in set-up and use (authenticator code and backup code), "sign out everywhere", the audit
// log and security headers. Uses a throwaway account in a throwaway organisation; removes everything.
//
//   PUPPETEER=<path to puppeteer-core> BROWSER=<path to msedge.exe> node --env-file=.env.local tests/security.e2e.mjs
import postgres from "postgres";
import { createHmac, randomBytes, scrypt } from "node:crypto";
import { promisify } from "node:util";

const BASE = process.env.BASE_URL ?? "http://localhost:3000";
const { default: puppeteer } = await import(process.env.PUPPETEER ?? "puppeteer-core");
const sql = postgres(process.env.DATABASE_URL, { max: 1, onnotice() {} });
let failures = 0;
const check = (ok, name) => {
  console.log(`${ok ? "PASS" : "FAIL"}  ${name}`);
  if (!ok) failures++;
};

// Same formats as lib/password.ts and lib/totp.ts.
const hash = async (pw) => {
  const salt = randomBytes(16);
  return `scrypt$${salt.toString("hex")}$${(await promisify(scrypt)(pw, salt, 64)).toString("hex")}`;
};
const B32 = "ABCDEFGHIJKLMNOPQRSTUVWXYZ234567";
const b32decode = (s) => {
  let bits = 0, value = 0;
  const out = [];
  for (const ch of s.replace(/\s/g, "").toUpperCase()) {
    value = (value << 5) | B32.indexOf(ch);
    bits += 5;
    if (bits >= 8) { out.push((value >>> (bits - 8)) & 255); bits -= 8; }
  }
  return Buffer.from(out);
};
const totp = (secret, t = Date.now()) => {
  const msg = Buffer.alloc(8);
  msg.writeBigUInt64BE(BigInt(Math.floor(t / 30000)));
  const h = createHmac("sha1", b32decode(secret)).update(msg).digest();
  const o = h[h.length - 1] & 15;
  return String((((h[o] & 127) << 24) | (h[o + 1] << 16) | (h[o + 2] << 8) | h[o + 3]) % 1e6).padStart(6, "0");
};

const tag = Date.now().toString(36);
const email = `test-sec-${tag}@example.com`;
const password = `Pw-${tag}-secure`;
const browser = await puppeteer.launch({ executablePath: process.env.BROWSER, headless: true });
let orgId = null;
const text = (p) => p.evaluate(() => document.body.innerText);
async function login(page, pw) {
  await page.goto(`${BASE}/login`, { waitUntil: "networkidle0" });
  await page.type("input[name=email]", email);
  await page.type("input[name=password]", pw);
  await Promise.all([page.waitForNetworkIdle({ idleTime: 800 }).catch(() => {}), page.click("form button[type=submit]")]);
  await new Promise((r) => setTimeout(r, 800));
}

try {
  const [org] = await sql`insert into organizations (name, slug, kind) values (${"Test Sec " + tag}, ${"sec-" + tag}, 'business') returning id`;
  orgId = org.id;
  await sql`insert into admins (email, name, password_hash, role, organization_id, org_role) values (${email}, 'Sec Test', ${await hash(password)}, 'admin', ${org.id}, 'owner')`;

  // ---- security headers
  const res = await fetch(`${BASE}/login`);
  check(res.headers.get("x-frame-options") === "DENY" && res.headers.get("x-content-type-options") === "nosniff", "Security headers present");

  // ---- lockout after 5 wrong passwords (the right one is then refused too, for 15 minutes)
  const ctx1 = await browser.createBrowserContext();
  const p1 = await ctx1.newPage();
  p1.setDefaultTimeout(90_000);
  for (let i = 0; i < 5; i++) await login(p1, "wrong-password-" + i);
  await login(p1, password);
  check(/locked/i.test(await text(p1)), "Locked after 5 wrong passwords (right password refused while locked)");
  const [locked] = await sql`select locked_until from admins where email = ${email}`;
  check(locked.locked_until > new Date(), "locked_until set");
  await sql`update admins set locked_until = null, failed_logins = 0 where email = ${email}`;
  await sql`delete from rate_limits where key like ${"%" + email}`;

  // ---- normal sign-in works, then 2FA set-up on /account/security
  await login(p1, password);
  check(p1.url().endsWith("/admin"), "Signed in with the right password");
  await p1.goto(`${BASE}/account/security`, { waitUntil: "networkidle0" });
  await Promise.all([p1.waitForSelector("code.select-all", { timeout: 60_000 }), p1.$$eval("button", (bs) => bs.find((b) => b.textContent.includes("Turn on two-step")).click())]);
  const secret = await p1.$eval("code.select-all", (c) => c.textContent.trim());
  check(/^[A-Z2-7]{32}$/.test(secret), "QR code and key shown");
  const [stored] = await sql`select totp_secret, totp_enabled from admins where email = ${email}`;
  check(stored.totp_secret.startsWith("v1.") && !stored.totp_secret.includes(secret) && !stored.totp_enabled, "Secret stored encrypted, not active until confirmed");
  await p1.type("input[name=code]", totp(secret));
  await Promise.all([p1.waitForFunction(() => document.body.innerText.includes("Backup codes")), p1.click("form:has(input[name=code]) button[type=submit]")]);
  const codes = await p1.$$eval("li.font-mono, ul.font-mono li", (lis) => lis.map((l) => l.textContent.trim()));
  check(codes.length === 10, "Two-step sign-in on; 10 backup codes shown once");

  // ---- signing in now asks for the code
  const ctx2 = await browser.createBrowserContext();
  const p2 = await ctx2.newPage();
  p2.setDefaultTimeout(90_000);
  await login(p2, password);
  check(p2.url().endsWith("/login/verify"), "Password alone leads to the code step");
  const cookies2 = await ctx2.cookies(BASE);
  check(!cookies2.some((c) => c.name === "ih_session"), "No session before the code");
  await p2.type("input[name=code]", "000000");
  await Promise.all([p2.waitForNetworkIdle({ idleTime: 800 }).catch(() => {}), p2.click("form button[type=submit]")]);
  check(/not right/.test(await text(p2)), "Wrong code refused");
  await p2.$eval("input[name=code]", (i) => (i.value = ""));
  await p2.type("input[name=code]", codes[0]);
  await Promise.all([p2.waitForNavigation({ waitUntil: "networkidle0" }).catch(() => {}), p2.click("form button[type=submit]")]);
  check(p2.url().endsWith("/admin"), "Backup code signs in");
  const [after] = await sql`select coalesce(array_length(totp_backup_codes,1),0)::int n from admins where email = ${email}`;
  check(after.n === 9, "Backup code used up (9 left)");

  // ---- sign out everywhere: the other browser (p1) loses its session, this one keeps it
  await p2.goto(`${BASE}/account/security`, { waitUntil: "networkidle0" });
  p2.once("dialog", (d) => d.accept());
  await Promise.all([p2.waitForFunction(() => document.body.innerText.includes("every other device")), p2.$$eval("button", (bs) => bs.find((b) => b.textContent.includes("Sign out everywhere")).click())]);
  await p1.goto(`${BASE}/admin`, { waitUntil: "networkidle0" });
  check(p1.url().includes("/login"), "Other device signed out");
  await p2.goto(`${BASE}/admin`, { waitUntil: "networkidle0" });
  check(p2.url().endsWith("/admin"), "This device still signed in");

  // ---- audit log shows the events, for this organisation
  await p2.goto(`${BASE}/admin/audit`, { waitUntil: "networkidle0" });
  const log = await text(p2);
  check(["login failed", "login locked", "2fa enabled", "login backup code used", "sessions ended everywhere"].every((a) => log.includes(a)), "Audit log lists the security events");
  const others = await sql`select count(*)::int n from audit_logs where organization_id = ${org.id} and actor_email <> ${email}`;
  check(others[0].n === 0, "Audit entries belong to this organisation only");
} catch (error) {
  failures++;
  console.log("FAIL  test stopped:", error.message.split("\n")[0]);
} finally {
  await browser.close();
  await sql`delete from rate_limits where key like ${"%" + email}`;
  if (orgId) {
    await sql`delete from audit_logs where organization_id = ${orgId}`;
    await sql`delete from admins where organization_id = ${orgId}`;
    await sql`delete from organizations where id = ${orgId}`;
  }
  await sql.end();
}
console.log(failures ? `\n${failures} check(s) FAILED` : "\nAll security checks passed.");
process.exit(failures ? 1 : 0);
