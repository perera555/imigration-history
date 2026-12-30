-- All or nothing: a failure leaves the database exactly as before.
BEGIN;

-- Families: a separate layer that groups single records (father, mother, children…).
-- New tables only: no existing table or column changes. Removing a family never changes a record.
CREATE TABLE "families" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "organization_id" UUID NOT NULL,
    "name" TEXT NOT NULL,
    "created_by" UUID,
    -- Secret invite link: someone with their own account opens it to add their own record. NULL = no link.
    "join_token" TEXT,
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT now(),
    "updated_at" TIMESTAMPTZ(6) NOT NULL DEFAULT now(),
    CONSTRAINT "families_pkey" PRIMARY KEY ("id")
);
CREATE INDEX "families_organization_id_idx" ON "families"("organization_id");
CREATE INDEX "families_created_by_idx" ON "families"("created_by");
CREATE UNIQUE INDEX "families_join_token_key" ON "families"("join_token");
ALTER TABLE "families" ADD CONSTRAINT "families_organization_id_fkey"
    FOREIGN KEY ("organization_id") REFERENCES "organizations"("id") ON DELETE CASCADE ON UPDATE NO ACTION;
ALTER TABLE "families" ADD CONSTRAINT "families_created_by_fkey"
    FOREIGN KEY ("created_by") REFERENCES "admins"("id") ON DELETE SET NULL ON UPDATE NO ACTION;

-- One row per person in a family. Deleting a record removes it from its families (the family stays).
CREATE TABLE "family_members" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "family_id" UUID NOT NULL,
    "profile_id" UUID NOT NULL,
    "relationship" TEXT NOT NULL DEFAULT 'Other',
    "position" INTEGER NOT NULL DEFAULT 0,
    "added_at" TIMESTAMPTZ(6) NOT NULL DEFAULT now(),
    CONSTRAINT "family_members_pkey" PRIMARY KEY ("id")
);
CREATE UNIQUE INDEX "family_members_family_id_profile_id_key" ON "family_members"("family_id", "profile_id");
CREATE INDEX "family_members_profile_id_idx" ON "family_members"("profile_id");
ALTER TABLE "family_members" ADD CONSTRAINT "family_members_family_id_fkey"
    FOREIGN KEY ("family_id") REFERENCES "families"("id") ON DELETE CASCADE ON UPDATE NO ACTION;
ALTER TABLE "family_members" ADD CONSTRAINT "family_members_profile_id_fkey"
    FOREIGN KEY ("profile_id") REFERENCES "profiles"("id") ON DELETE CASCADE ON UPDATE NO ACTION;

COMMIT;
