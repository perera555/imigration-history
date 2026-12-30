import { test } from "node:test";
import assert from "node:assert/strict";
import { familyAlerts, familyTrips, travelledTogether } from "../lib/family/logic.ts";
import type { Trip } from "../lib/data.ts";

const trip = (id: string, countryCode: string, departureDate: string, returnDate: string | null, city: string | null = null): Trip => ({
  id,
  profileId: "p",
  countryCode,
  city,
  departureDate,
  returnDate,
  purpose: "Holiday",
  passportNumber: null,
  notes: null,
  stayedAt: null,
  stayedAddress: null,
});

const father = { fullName: "Sunil Perera", relationship: "Father" };
const mother = { fullName: "Kamala Perera", relationship: "Mother" };
const son = { fullName: "Nimal Perera", relationship: "Son" };

test("family trips: everyone's trips in one list, newest first, with member and relationship", () => {
  const all = familyTrips([
    { member: father, trips: [trip("a", "JP", "2025-04-01", "2025-04-10")] },
    { member: son, trips: [trip("b", "TH", "2026-01-05", "2026-01-12")] },
  ]);
  assert.deepEqual(
    all.map((t) => [t.id, t.member, t.relationship]),
    [
      ["b", "Nimal Perera", "Son"],
      ["a", "Sunil Perera", "Father"],
    ],
  );
});

test("travelled together: overlapping dates in the same country join; alone or other countries don't", () => {
  const all = familyTrips([
    { member: father, trips: [trip("f1", "JP", "2025-04-01", "2025-04-10", "Tokyo"), trip("f2", "AE", "2024-02-01", "2024-02-05")] },
    { member: mother, trips: [trip("m1", "JP", "2025-04-03", "2025-04-12", "Osaka")] },
    { member: son, trips: [trip("s1", "JP", "2025-04-11", "2025-04-15"), trip("s2", "TH", "2025-04-02", "2025-04-08")] },
  ]);
  const together = travelledTogether(all, "2026-12-30");
  assert.equal(together.length, 1);
  const [g] = together;
  assert.equal(g.countryCode, "JP");
  assert.equal(g.from, "2025-04-01");
  assert.equal(g.to, "2025-04-15");
  // The son's trip overlaps the mother's (11–12 April), so all three are one trip together.
  assert.deepEqual(g.members.map((m) => m.relationship).sort(), ["Father", "Mother", "Son"]);
  assert.deepEqual(g.cities, ["Tokyo", "Osaka"]);
});

test("travelled together: one person's two trips are not 'together'; still abroad counts until today", () => {
  const all = familyTrips([
    { member: father, trips: [trip("a", "IN", "2026-12-01", "2026-12-03"), trip("b", "IN", "2026-12-02", "2026-12-04")] },
    { member: mother, trips: [trip("c", "GB", "2026-12-20", null)] },
    { member: son, trips: [trip("d", "GB", "2026-12-28", null)] },
  ]);
  const together = travelledTogether(all, "2026-12-30");
  assert.equal(together.length, 1);
  assert.equal(together[0].countryCode, "GB");
  assert.equal(together[0].to, null);
});

test("family alerts: passports within 6 months, visas within 60 days, used and old visas ignored", () => {
  const today = new Date("2026-06-01T10:00:00Z");
  const alerts = familyAlerts(
    [
      {
        member: father,
        profile: { passportExpiryDate: "2026-09-01" },
        visas: [
          { countryCode: "JP", visaType: "Tourist", expiryDate: "2026-06-20", status: null },
          { countryCode: "AE", visaType: "Tourist", expiryDate: "2026-06-10", status: "Used" },
          { countryCode: "TH", visaType: "Tourist", expiryDate: "2025-01-01", status: null },
        ],
      },
      { member: son, profile: { passportExpiryDate: "2026-05-01" }, visas: [] },
      { member: mother, profile: { passportExpiryDate: "2030-01-01" }, visas: [] },
    ],
    (c) => ({ JP: "Japan" })[c] ?? c,
    today,
  );
  assert.deepEqual(
    alerts.map((a) => [a.member, a.what, a.tone]),
    [
      ["Nimal Perera", "Passport", "expired"],
      ["Sunil Perera", "Japan Tourist visa", "soon"],
      ["Sunil Perera", "Passport", "soon"],
    ],
  );
});
