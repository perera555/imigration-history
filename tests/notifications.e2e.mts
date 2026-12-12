// Integration test of the expiry reminder job against the database, with email sending replaced by a fake
// (nothing is emailed). Checks: right documents picked, Sinhala setting honoured, each step sent only once,
// only owners/admins receive it, and nothing is marked sent when email fails.
//
//   node --env-file=.env.local --conditions=react-server --experimental-strip-types tests/notifications.e2e.mts
import postgres from "postgres";

const sql = postgres(process.env.DATABASE_URL!, { max: 1, onnotice() {} });
let failures = 0;
const check = (ok: unknown, name: string) => {
  console.log(`${ok ? "PASS" : "FAIL"}  ${name}`);
  if (!ok) failures++;
};
const sentMail: { to: string[]; subject: string; html: string }[] = [];
let emailWorks = true;
const realFetch = globalThis.fetch;
globalThis.fetch = (async (url: string, init?: RequestInit) => {
  if (String(url).startsWith("https://api.resend.com/")) {
    if (!emailWorks) return new Response("fail", { status: 500 });
    sentMail.push(JSON.parse(String(init?.body)));
    return new Response("{}", { status: 200 });
  }
  return realFetch(url, init);
}) as typeof fetch;
process.env.RESEND_API_KEY = "test-not-real";

const tag = Date.now().toString(36);
let orgId: string | null = null;
try {
  const [o] = await sql`insert into organizations (name, slug, kind, settings) values (${"Notify Org " + tag}, ${"ntf-" + tag}, 'business', ${sql.json({ locale: "si" })}) returning id`;
  orgId = o.id;
  await sql`insert into admins (email, name, password_hash, role, organization_id, org_role) values
    (${`owner-${tag}@example.com`}, 'O', 'x', 'admin', ${orgId}, 'owner'),
    (${`emp-${tag}@example.com`}, 'E', 'x', 'admin', ${orgId}, 'employee')`;
  const [p] = await sql`insert into profiles (full_name, organization_id, passport_expiry_date) values (${"Notify Person " + tag}, ${orgId}, current_date + 30) returning id`;
  await sql`insert into visas (profile_id, country_code, visa_type, expiry_date) values (${p.id}, 'GB', '', current_date + 5), (${p.id}, 'AU', '', current_date + 200)`;

  const { sendExpiryReminders } = await import("../lib/notifications.ts");

  emailWorks = false;
  await sendExpiryReminders();
  const [{ n: marked0 }] = await sql`select count(*)::int as n from audit_logs where organization_id = ${orgId} and action = 'notify.expiry'`;
  check(marked0 === 0, "email failure: nothing marked as sent (retried next run)");

  emailWorks = true;
  sentMail.length = 0;
  const r1 = await sendExpiryReminders();
  const mine = sentMail.filter((m) => m.html.includes("Notify Person " + tag));
  check(r1.configured && mine.length === 1, "one digest email for the organisation");
  check(mine[0]?.to.join() === `owner-${tag}@example.com`, "sent to the owner only (not employees)");
  check(mine[0]?.subject.includes("ගමන් ලේඛන 2"), "Sinhala subject, 2 documents");
  check(mine[0]?.html.includes("වීසා GB") && !mine[0]?.html.includes("AU"), "visa in 5 days included, visa in 200 days not");

  sentMail.length = 0;
  await sendExpiryReminders();
  check(!sentMail.some((m) => m.html.includes("Notify Person " + tag)), "second run the same day sends nothing again");
} catch (e) {
  console.error(e);
  failures++;
} finally {
  if (orgId) {
    await sql`delete from audit_logs where organization_id = ${orgId}`;
    await sql`delete from profiles where organization_id = ${orgId}`;
    await sql`delete from admins where organization_id = ${orgId}`;
    await sql`delete from organizations where id = ${orgId}`;
  }
  await sql.end();
}
console.log(failures ? `\n${failures} check(s) failed` : "\nAll notification checks passed");
process.exit(failures ? 1 : 0);
