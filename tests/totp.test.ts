// RFC 6238 test vectors + behaviour of codes and backup codes. Run: npm test
import { test } from "node:test";
import assert from "node:assert/strict";
import { base32Decode, base32Encode, hashBackupCode, newBackupCodes, newTotpSecret, totpCode, verifyTotp } from "../lib/totp.ts";

const rfcSecret = base32Encode(Buffer.from("12345678901234567890")); // RFC 6238 SHA1 key

test("RFC 6238 test vectors (last 6 digits)", () => {
  assert.equal(totpCode(rfcSecret, 59_000), "287082");
  assert.equal(totpCode(rfcSecret, 1_111_111_109_000), "081804");
  assert.equal(totpCode(rfcSecret, 1_234_567_890_000), "005924");
  assert.equal(totpCode(rfcSecret, 2_000_000_000_000), "279037");
});

test("base32 round trip", () => {
  const b = Buffer.from([0, 1, 2, 250, 255, 7]);
  assert.deepEqual(base32Decode(base32Encode(b)), b);
});

test("verify: current and neighbouring steps only; bad input refused", () => {
  const s = newTotpSecret();
  const now = Date.now();
  assert.equal(verifyTotp(s, totpCode(s, now), now), true);
  assert.equal(verifyTotp(s, totpCode(s, now - 30_000), now), true);
  assert.equal(verifyTotp(s, totpCode(s, now - 120_000), now), false);
  for (const bad of ["", "12345", "abcdef", "1234567"]) assert.equal(verifyTotp(s, bad, now), false);
});

test("backup codes: unique, hash ignores case and dashes", () => {
  const codes = newBackupCodes();
  assert.equal(new Set(codes).size, 10);
  assert.match(codes[0], /^[a-z2-7]{4}-[a-z2-7]{4}$/);
  assert.equal(hashBackupCode(codes[0]), hashBackupCode(codes[0].toUpperCase().replace("-", "")));
});
