import { test } from "node:test";
import assert from "node:assert/strict";
import { countriesVisited, expiryAlerts, tripsByYear } from "../lib/insights.ts";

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
