import { test } from "node:test";
import assert from "node:assert/strict";
import { countriesVisited, expiryAlerts, latestHistory, tripsByYear } from "../lib/insights.ts";

const today = new Date("2026-06-01T10:00:00Z");

test("expiry alerts: expired passport, visa soon, far-future and old visas ignored", () => {
  const alerts = expiryAlerts(
    { passportExpiryDate: "2026-05-01" },
    [
      { countryCode: "GB", visaType: "Visitor", expiryDate: "2026-06-11" },
      { countryCode: "AU", visaType: "", expiryDate: "2027-06-01" },
      { countryCode: "JP", visaType: "", expiryDate: "2020-01-01" },
    ],
    today,
  );
  assert.deepEqual(alerts.map((a) => [a.what, a.daysLeft, a.tone]), [
    ["Passport", -31, "expired"],
    ["Visa GB (Visitor)", 10, "soon"],
  ]);
});

test("expiry alerts: 6-month window for passports", () => {
  assert.equal(expiryAlerts({ passportExpiryDate: "2026-11-27" }, [], today).length, 1);
  assert.equal(expiryAlerts({ passportExpiryDate: "2026-12-01" }, [], today).length, 0);
  assert.equal(expiryAlerts({ passportExpiryDate: null }, [], today).length, 0);
});

test("timeline and countries", () => {
  const trips = [
    { countryCode: "JP", departureDate: "2024-03-01" },
    { countryCode: "FR", departureDate: "2023-05-01" },
    { countryCode: "JP", departureDate: "2023-01-10" },
  ];
  assert.deepEqual(tripsByYear(trips), [
    { year: "2023", trips: 2, countries: ["FR", "JP"] },
    { year: "2024", trips: 1, countries: ["JP"] },
  ]);
  assert.deepEqual(countriesVisited(trips)[0], { countryCode: "JP", visits: 2, first: "2023-01-10", last: "2024-03-01" });
});

const trip = (countryCode: string, departureDate: string, returnDate: string | null) =>
  ({ id: countryCode + departureDate, profileId: "p", countryCode, city: null, departureDate, returnDate, purpose: "", passportNumber: null, notes: null, stayedAt: null, stayedAddress: null });

test("latest history: last 12 months, newest first, clipped days", () => {
  const h = latestHistory(
    [
      trip("TH", "2025-05-20", "2025-06-05"), // overlaps the start of the window (2025-06-01): 5 days counted
      trip("JP", "2026-03-01", "2026-03-10"), // 10 days
      trip("FR", "2024-01-01", "2024-01-05"), // older: not in the period
      trip("AE", "2026-05-30", null), // still abroad: up to today (3 days)
    ],
    today,
  );
  assert.equal(h?.mode, "12m");
  assert.equal(h?.from, "2025-06-01");
  assert.equal(h?.to, "2026-06-01");
  assert.deepEqual(h?.trips.map((t) => t.countryCode), ["AE", "JP", "TH"]);
  assert.equal(h?.countries, 3);
  assert.equal(h?.daysAbroad, 5 + 10 + 3);
});

test("latest history: no trips in 12 months → latest year with trips", () => {
  const h = latestHistory([trip("FR", "2023-05-01", "2023-05-04"), trip("GB", "2024-12-30", "2025-01-03"), trip("IN", "2022-02-01", "2022-02-02")], today);
  assert.equal(h?.mode, "year");
  assert.equal(h?.from, "2024-01-01");
  assert.equal(h?.to, "2024-12-31");
  assert.deepEqual(h?.trips.map((t) => t.countryCode), ["GB"]);
  assert.equal(h?.daysAbroad, 2); // 30 and 31 December
});

test("latest history: no trips", () => {
  assert.equal(latestHistory([], today), null);
});
