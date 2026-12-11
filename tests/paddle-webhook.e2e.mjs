// End-to-end test of the Paddle webhook against a LOCAL app started with a test secret:
//   PADDLE_WEBHOOK_SECRET=<test value> npm run dev
//   PADDLE_WEBHOOK_SECRET=<same value> node --env-file=.env.local tests/paddle-webhook.e2e.mjs
// Sends signed test events (as Paddle would) for a throwaway organisation and a temporary test plan,
// checks subscription → licence, payment, duplicate delivery, bad signature, refund and cancellation,
// then removes everything it created. No real payment is involved and nothing is sent to Paddle.
import postgres from "postgres";
import { createHmac } from "node:crypto";
import { SignJWT } from "jose";

const BASE = process.env.BASE_URL ?? "http://localhost:3000";
const secret = process.env.PADDLE_WEBHOOK_SECRET;
if (!secret) throw new Error("Set PADDLE_WEBHOOK_SECRET (the same test value the local app was started with).");
const sql = postgres(process.env.DATABASE_URL, { max: 1, onnotice() {} });

let failures = 0;
const check = (ok, name) => {
  console.log(`${ok ? "PASS" : "FAIL"}  ${name}`);
  if (!ok) failures++;
};
const sign = (body) => {
  const ts = Math.floor(Date.now() / 1000);
  return `ts=${ts};h1=${createHmac("sha256", secret).update(`${ts}:${body}`).digest("hex")}`;
};
async function send(event, signature) {
  const body = JSON.stringify(event);
  const res = await fetch(`${BASE}/api/paddle/webhook`, {
    method: "POST",
    headers: { "Content-Type": "application/json", "Paddle-Signature": signature ?? sign(body) },
    body,
  });
  return { status: res.status, json: await res.json().catch(() => null) };
}

const tag = Date.now().toString(36);
const plan = `test_plan_${tag}`;
const price = `pri_test${tag}monthly`;
const subId = `sub_test${tag}`;
const txnId = `txn_test${tag}`;
const created = { org: null, events: [] };
const ev = (type, data) => {
  const e = { event_id: `evt_test${tag}_${created.events.length}`, event_type: type, occurred_at: new Date().toISOString(), notification_id: `ntf_${tag}`, data };
  created.events.push(e.event_id);
  return e;
};

try {
  const [org] = await sql`insert into organizations (name, slug, kind) values (${"Test Paddle " + tag}, ${"paddle-" + tag}, 'business') returning id`;
  created.org = org.id;
  const [owner] = await sql`insert into admins (email, name, password_hash, role, organization_id, org_role)
    values (${`test-owner-${tag}@example.com`}, 'Owner', 'x', 'admin', ${org.id}, 'owner') returning id, email`;
  await sql`insert into plans (code, name, edition, price_monthly_cents, price_yearly_cents, limits, features, paddle_price_monthly, sort_order, active)
    values (${plan}, 'Test plan', 'business', 2900, 29000, '{"users":5,"customers":10,"devices":5,"branches":1,"storageMb":100}', ${["profiles"]}, ${price}, 99, false)`;
  const subscription = (status, extra = {}) => ({
    id: subId,
    status,
    customer_id: `ctm_test${tag}`,
    items: [{ price: { id: price, billing_cycle: { interval: "month", frequency: 1 } } }],
    current_billing_period: { starts_at: new Date().toISOString(), ends_at: new Date(Date.now() + 30 * 86_400_000).toISOString() },
    scheduled_change: null,
    custom_data: { organizationId: org.id },
    ...extra,
  });

  // Bad signatures are refused before anything is stored
  const forged = ev("subscription.created", subscription("active"));
  check((await send(forged, "ts=1;h1=" + "0".repeat(64))).status === 401, "Forged signature → 401");
  check((await sql`select 1 from webhook_events where event_id = ${forged.event_id}`).length === 0, "Forged event not stored");
  check((await sql`select 1 from subscriptions where provider_subscription_id = ${subId}`).length === 0, "Forged event created nothing");

  // Subscription created → subscription + active licence
  const createdEvent = ev("subscription.created", subscription("active"));
  const r1 = await send(createdEvent);
  check(r1.status === 200 && r1.json?.result === "subscription active", "subscription.created processed");
  const [s] = await sql`select id, plan_code, status, organization_id from subscriptions where provider_subscription_id = ${subId}`;
  check(s?.plan_code === plan && s.organization_id === org.id, "Plan decided from the configured price id");
  const [lic] = await sql`select id, status, expires_at from licences where subscription_id = ${s.id}`;
  check(lic?.status === "active" && lic.expires_at > new Date(), "Licence active until the end of the period");

  // The same event delivered again changes nothing
  check((await send(createdEvent)).json?.result === "duplicate", "Duplicate delivery ignored");
  check((await sql`select count(*)::int n from licences where subscription_id = ${s.id}`)[0].n === 1, "Still exactly one licence");

  // Payment completed → invoice recorded
  const r2 = await send(ev("transaction.completed", { id: txnId, status: "completed", subscription_id: subId, invoice_number: `T-${tag}`, currency_code: "USD", billed_at: new Date().toISOString(), details: { totals: { grand_total: "2900" } } }));
  check(r2.json?.result === "payment recorded", "transaction.completed recorded");
  const [pay] = await sql`select amount_cents, status, organization_id from payments where provider_transaction_id = ${txnId}`;
  check(pay?.amount_cents === 2900 && pay.status === "completed" && pay.organization_id === org.id, "Payment stored for the right organisation");

  // Refund approved (sent as created and again as updated) → counted once
  const adj = { id: `adj_test${tag}`, action: "refund", status: "approved", transaction_id: txnId, totals: { total: "2900" } };
  await send(ev("adjustment.created", adj));
  const r3 = await send(ev("adjustment.updated", adj));
  check(r3.json?.result === "refund already counted", "Same refund in a second event not counted twice");
  const [refunded] = await sql`select refunded_cents, status from payments where provider_transaction_id = ${txnId}`;
  check(refunded.refunded_cents === 2900 && refunded.status === "refunded", "Payment marked refunded");

  // Owner sees the plan through the licence check API
  const cookie = `ih_session=${await new SignJWT({ email: owner.email }).setProtectedHeader({ alg: "HS256" }).setSubject(owner.id).setIssuedAt().setExpirationTime("5m").sign(new TextEncoder().encode(process.env.SESSION_SECRET))}`;
  const licenceCheck = async () =>
    (await fetch(`${BASE}/api/licence/check`, { method: "POST", headers: { cookie, "Content-Type": "application/json" }, body: JSON.stringify({ deviceId: `paddle-test-${tag}-device` }) })).json();
  const a1 = await licenceCheck();
  check(a1.plan === "Test plan" && a1.state === "active", "Organisation is on the paid plan");

  // Cancelled → licence cancelled, organisation read-only, data kept
  const r4 = await send(ev("subscription.canceled", subscription("canceled", { canceled_at: new Date().toISOString() })));
  check(r4.json?.result === "subscription canceled", "subscription.canceled processed");
  check((await sql`select status from licences where id = ${lic.id}`)[0].status === "cancelled", "Licence cancelled");
  const a2 = await licenceCheck();
  check(a2.readOnly === true && a2.plan === "Free", "After cancellation: Free plan, read-only (data kept)");
  const events = (await sql`select type from licence_events where licence_id = ${lic.id}`).map((e) => e.type);
  check(events.includes("created") && events.includes("cancelled"), "Licence history from Paddle events");
} catch (error) {
  failures++;
  console.log("FAIL  test stopped:", error.message.split("\n")[0]);
} finally {
  if (created.events.length) await sql`delete from webhook_events where event_id in ${sql(created.events)}`;
  if (created.org) {
    await sql`delete from licences where organization_id = ${created.org}`;
    await sql`delete from payments where organization_id = ${created.org}`;
    await sql`delete from subscriptions where organization_id = ${created.org}`;
    await sql`delete from audit_logs where organization_id = ${created.org}`;
    await sql`delete from admins where organization_id = ${created.org}`;
    await sql`delete from organizations where id = ${created.org}`;
  }
  await sql`delete from plans where code = ${plan}`;
  await sql.end();
}
console.log(failures ? `\n${failures} check(s) FAILED` : "\nAll Paddle webhook checks passed.");
process.exit(failures ? 1 : 0);
