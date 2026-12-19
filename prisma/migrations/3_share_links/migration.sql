-- All or nothing: a failure leaves the database exactly as before.
BEGIN;

-- Share link: a secret token the customer creates to let anyone with the link view the record and all its
-- documents (read-only). NULL = sharing off. Turning it off or making a new link stops the old link at once.
ALTER TABLE "profiles" ADD COLUMN "share_token" TEXT;
CREATE UNIQUE INDEX "profiles_share_token_key" ON "profiles"("share_token");

COMMIT;
