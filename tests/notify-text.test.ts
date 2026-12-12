import { test } from "node:test";
import assert from "node:assert/strict";
import { documentLabel, localeOf, reminderEmail, reminderStep } from "../lib/notify-text.ts";

test("reminder steps", () => {
  assert.deepEqual([-1, 0, 1, 7, 8, 30, 31, 90, 91].map(reminderStep), [null, 0, 7, 7, 30, 30, 90, 90, null]);
});

test("English and Sinhala emails, HTML escaped", () => {
  const items = [{ traveller: "A <b>", document: documentLabel("en", "passport"), date: "2026-07-01", daysLeft: 30 }];
  const en = reminderEmail("en", "Acme & Co", items);
  assert.equal(en.subject, "1 travel document expiring soon");
  assert.ok(en.html.includes("Acme &amp; Co") && en.html.includes("A &lt;b&gt;") && en.html.includes("in 30 days"));
  const si = reminderEmail("si", "Acme", [{ ...items[0], document: documentLabel("si", "visa", "GB") }]);
  assert.ok(si.subject.includes("ගමන් ලේඛන 1"));
  assert.ok(si.html.includes("වීසා GB") && si.html.includes("දින 30කින්"));
  assert.equal(localeOf("si"), "si");
  assert.equal(localeOf("fr"), "en");
});
