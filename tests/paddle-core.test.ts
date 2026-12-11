// Unit tests for Paddle webhook signatures and event mapping. Run: npm test
import { test } from "node:test";
import assert from "node:assert/strict";
import { paymentRecord, paymentStatus, refundRecord, signPaddleBody, subscriptionChange, verifyPaddleSignature } from "../lib/paddle-core.ts";

const secret = "pdl_ntfset_test_secret_value";
const body = JSON.stringify({ event_id: "evt_1", event_type: "subscription.created", data: {} });

test("signature: valid, tampered, wrong secret, expired, rotated secrets, malformed", () => {
  const now = Date.now();
  const header = signPaddleBody(body, secret, Math.floor(now / 1000));
  assert.equal(verifyPaddleSignature(header, body, secret, now), true);
  assert.equal(verifyPaddleSignature(header, body + " ", secret, now), false);
  assert.equal(verifyPaddleSignature(header, body, "other", now), false);
  assert.equal(verifyPaddleSignature(header, body, secret, now + 10 * 60_000), false, "older than 5 minutes");
  const ts = Math.floor(now / 1000);
  const rotated = `ts=${ts};h1=${"0".repeat(64)};${signPaddleBody(body, secret, ts).split(";")[1]}`;
  assert.equal(verifyPaddleSignature(rotated, body, secret, now), true);
  for (const bad of [null, "", "ts=abc;h1=00", `ts=${ts}`, `h1=${"a".repeat(64)}`]) assert.equal(verifyPaddleSignature(bad, body, secret, now), false);
});

const org = "11111111-1111-4111-8111-111111111111";
const sub = (over: Record<string, unknown> = {}) => ({
  id: "sub_01",
  status: "active",
  customer_id: "ctm_01",
  items: [{ price: { id: "pri_01", billing_cycle: { interval: "year", frequency: 1 } } }],
  current_billing_period: { starts_at: "2026-12-01T00:00:00Z", ends_at: "2027-12-01T00:00:00Z" },
  scheduled_change: null,
  custom_data: { organizationId: org },
  ...over,
});

test("subscription: active → licence active until the period end (+1 day)", () => {
  const c = subscriptionChange(sub())!;
  assert.equal(c.organizationId, org);
  assert.equal(c.interval, "year");
  assert.equal(c.priceId, "pri_01");
  assert.equal(c.licence.status, "active");
  assert.equal(c.licence.expiresAt?.toISOString(), "2027-12-02T00:00:00.000Z");
});

test("subscription: scheduled cancel, past due grace, paused, canceled", () => {
  assert.equal(subscriptionChange(sub({ scheduled_change: { action: "cancel", effective_at: "2027-12-01T00:00:00Z" } }))!.cancelAtPeriodEnd, true);
  assert.equal(subscriptionChange(sub({ status: "past_due" }))!.licence.expiresAt?.toISOString(), "2027-12-08T00:00:00.000Z");
  assert.equal(subscriptionChange(sub({ status: "paused" }))!.licence.status, "suspended");
  const c = subscriptionChange(sub({ status: "canceled", canceled_at: "2027-03-01T00:00:00Z" }))!;
  assert.equal(c.licence.status, "cancelled");
  assert.equal(c.licence.expiresAt?.toISOString(), "2027-03-01T00:00:00.000Z");
});

test("subscription: bad organisation id or object is ignored", () => {
  assert.equal(subscriptionChange(sub({ custom_data: { organizationId: "'; drop table x" } }))!.organizationId, null);
  assert.equal(subscriptionChange({ id: "txn_1" }), null);
});

test("payments and refunds", () => {
  const p = paymentRecord({ id: "txn_1", status: "completed", subscription_id: "sub_01", invoice_number: "325-10001", currency_code: "usd", billed_at: "2026-12-01T00:00:00Z", details: { totals: { grand_total: "29000" } } })!;
  assert.equal(p.amountCents, 29000);
  assert.equal(p.currency, "USD");
  assert.equal(paymentRecord({ id: "txn_1", status: "billed", details: { totals: { grand_total: "1" } } }), null, "only completed");
  assert.deepEqual(refundRecord({ id: "adj_1", action: "refund", status: "approved", transaction_id: "txn_1", totals: { total: "29000" } }), { adjustmentId: "adj_1", providerTransactionId: "txn_1", refundedCents: 29000 });
  assert.equal(refundRecord({ id: "adj_1", action: "refund", status: "pending_approval", transaction_id: "txn_1", totals: { total: "1" } }), null);
  assert.equal(paymentStatus(100, 0), "completed");
  assert.equal(paymentStatus(100, 40), "partially_refunded");
  assert.equal(paymentStatus(100, 100), "refunded");
});
