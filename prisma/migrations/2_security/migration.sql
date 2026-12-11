-- All or nothing: a failure leaves the database exactly as before.
BEGIN;

-- Two-factor sign-in: one-time backup codes (hashed), used when the authenticator app isn't at hand.
ALTER TABLE "admins" ADD COLUMN "totp_backup_codes" TEXT[] NOT NULL DEFAULT '{}';
-- "Sign out everywhere" and password changes end every other session: sessions carry this number.
ALTER TABLE "admins" ADD COLUMN "session_version" INTEGER NOT NULL DEFAULT 0;

COMMIT;
