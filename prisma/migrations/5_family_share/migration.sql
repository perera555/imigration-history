-- All or nothing: a failure leaves the database exactly as before.
BEGIN;

-- Family share link: a secret token that lets anyone with the link view the family (read-only), its PDF and
-- a ZIP of everyone's record PDFs. NULL = sharing off. New column on the family table only.
ALTER TABLE "families" ADD COLUMN "share_token" TEXT;
CREATE UNIQUE INDEX "families_share_token_key" ON "families"("share_token");

COMMIT;
