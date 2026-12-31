import { test } from "node:test";
import assert from "node:assert/strict";
import { datesIn, readFreeText, readMrz } from "../lib/free-reader.ts";

test("passport MRZ lines fill the passport details", () => {
  const text = [
    "REPUBLIC OF EXAMPLE PASSPORT",
    "P<LKAPERERA<<ANURA<KUMARA<<<<<<<<<<<<<<<<<<<",
    "N12345678<LKA8503125M3001019<<<<<<<<<<<<<<02",
  ].join("\n");
  const m = readMrz(text);
  assert.equal(m?.fullName, "Anura Kumara Perera");
  assert.equal(m?.passportNumber, "N12345678");
  assert.equal(m?.dateOfBirth, "1985-03-12");
  assert.equal(m?.sex, "Male");
  assert.equal(m?.passportExpiryDate, "2030-01-01");
  assert.match(m?.nationality ?? "", /Sri Lank/);
});

test("MRZ survives common scan mistakes (spaces, « for <)", () => {
  const m = readMrz("P<GBRSMITH<<JANE«««««««««««««««««««««««««\nX 1234567 8<GBR9001015F2805059<<<<<<<<<<<<<<04");
  assert.equal(m?.fullName, "Jane Smith");
  assert.equal(m?.sex, "Female");
  assert.equal(m?.dateOfBirth, "1990-01-01");
});

test("passport labels: surname and given names, also with the value on the next line", () => {
  assert.equal(readFreeText("Surname: PERERA\nGiven names: ANURA KUMARA").profile.fullName, "Anura Kumara Perera");
  assert.equal(readFreeText("Surname / Nom\nSILVA\nGiven names / Prénoms\nKAMALA").profile.fullName, "Kamala Silva");
});

test("dates in many formats", () => {
  assert.deepEqual(datesIn("12/03/2019 to 2019-04-01, 5th May 2020, June 7, 2021"), [
    "2019-03-12",
    "2019-04-01",
    "2020-05-05",
    "2021-06-07",
  ]);
});

test("labels and trip lines fill the form", () => {
  const text = [
    "Name: Kamala Silva",
    "Date of Birth: 14/02/1970",
    "Passport No: N 4567890",
    "NIC: 701234567V",
    "Email: kamala@example.com",
    "Thailand 10/01/2019 20/01/2019 Tourism",
    "Dubai 01 Mar 2020 - 15 Mar 2020 Business",
    "Japan",
    "05/06/2022 12/06/2022",
  ].join("\n");
  const r = readFreeText(text);
  assert.equal(r.profile.fullName, "Kamala Silva");
  assert.equal(r.profile.dateOfBirth, "1970-02-14");
  assert.equal(r.profile.passportNumber, "N4567890");
  assert.equal(r.profile.nationalId, "701234567V");
  assert.equal(r.profile.email, "kamala@example.com");
  assert.equal(r.trips.length, 3);
  assert.deepEqual(
    r.trips.map((t) => [t.countryCode, t.city, t.departureDate, t.returnDate, t.purpose]),
    [
      ["TH", null, "2019-01-10", "2019-01-20", "Tourism"],
      ["AE", "Dubai", "2020-03-01", "2020-03-15", "Business"],
      ["JP", null, "2022-06-05", "2022-06-12", ""],
    ],
  );
});
