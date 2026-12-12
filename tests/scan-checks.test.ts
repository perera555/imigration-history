import { test } from "node:test";
import assert from "node:assert/strict";
import { scanChecks } from "../lib/scan-checks.ts";

const today = new Date("2026-06-01T00:00:00Z");

test("clean data gives no warnings", () => {
  const out = scanChecks(
    { fullName: "A B", dateOfBirth: "1980-01-01", passportNumber: "N1234567", passportIssueDate: "2020-01-01", passportExpiryDate: "2030-01-01" },
    [{ countryCode: "JP", departureDate: "2024-01-01", returnDate: "2024-01-10" }, { countryCode: "FR", departureDate: "2024-02-01", returnDate: null }],
    today,
  );
  assert.deepEqual(out, []);
});

test("catches bad dates, duplicates, overlaps and odd passport numbers", () => {
  const out = scanChecks(
    { fullName: "", dateOfBirth: "1990-01-01", passportNumber: "N12-34", passportIssueDate: "2025-01-01", passportExpiryDate: "2024-01-01" },
    [
      { countryCode: "JP", departureDate: "2024-01-01", returnDate: "2023-12-01" },
      { countryCode: "JP", departureDate: "2024-01-01", returnDate: null },
      { countryCode: "FR", departureDate: "2027-01-01", returnDate: null },
      { countryCode: "US", departureDate: "1985-05-05", returnDate: null },
      { countryCode: "GB", departureDate: "2022-01-01", returnDate: "2022-03-01" },
      { countryCode: "DE", departureDate: "2022-02-01", returnDate: "2022-02-05" },
      { countryCode: "IT", departureDate: "2022-13-40", returnDate: null },
    ],
    today,
  );
  const has = (s: string) => assert.ok(out.some((o) => o.includes(s)), `missing: ${s}\n${out.join("\n")}`);
  has("No name");
  has("not after its issue date");
  has("looks unusual");
  has("return 2023-12-01 is before departure");
  has("appears twice");
  has("departure is in the future");
  has("before the date of birth");
  has("Trips overlap: GB");
  has('"2022-13-40" is not valid');
});
