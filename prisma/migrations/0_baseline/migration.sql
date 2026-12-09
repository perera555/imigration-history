-- CreateSchema
CREATE SCHEMA IF NOT EXISTS "public";

-- CreateTable
CREATE TABLE "admins" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "email" TEXT NOT NULL,
    "name" TEXT NOT NULL DEFAULT '',
    "password_hash" TEXT NOT NULL,
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "role" TEXT NOT NULL DEFAULT 'admin',
    "profile_id" UUID,

    CONSTRAINT "admins_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "boarding_passes" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "profile_id" UUID NOT NULL,
    "trip_id" UUID,
    "direction" TEXT,
    "airline" TEXT,
    "flight_number" TEXT,
    "from_airport" TEXT,
    "to_airport" TEXT,
    "flight_date" DATE,
    "seat" TEXT,
    "booking_ref" TEXT,
    "notes" TEXT,
    "file_name" TEXT,
    "mime" TEXT,
    "size" INTEGER,
    "data" BYTEA,
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "checkin_url" TEXT,
    "checked_in" BOOLEAN NOT NULL DEFAULT false,

    CONSTRAINT "boarding_passes_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "hotel_cache" (
    "country" TEXT NOT NULL,
    "city" TEXT NOT NULL,
    "hotels" JSONB NOT NULL DEFAULT '[]',
    "fetched_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "hotel_cache_pkey" PRIMARY KEY ("country","city")
);

-- CreateTable
CREATE TABLE "passport_documents" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "profile_id" UUID NOT NULL,
    "passport_number" TEXT NOT NULL,
    "file_name" TEXT NOT NULL,
    "mime" TEXT NOT NULL,
    "size" INTEGER NOT NULL,
    "data" BYTEA NOT NULL,
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "page_count" INTEGER,
    "complete" BOOLEAN NOT NULL DEFAULT true,

    CONSTRAINT "passport_documents_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "passport_pages" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "profile_id" UUID NOT NULL,
    "passport_number" TEXT NOT NULL,
    "page_no" SMALLINT NOT NULL,
    "file_name" TEXT NOT NULL,
    "mime" TEXT NOT NULL,
    "size" INTEGER NOT NULL,
    "data" BYTEA NOT NULL,
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "passport_pages_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "password_resets" (
    "token_hash" TEXT NOT NULL,
    "admin_id" UUID NOT NULL,
    "expires_at" TIMESTAMPTZ(6) NOT NULL,
    "used_at" TIMESTAMPTZ(6),

    CONSTRAINT "password_resets_pkey" PRIMARY KEY ("token_hash")
);

-- CreateTable
CREATE TABLE "profiles" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "full_name" TEXT NOT NULL,
    "date_of_birth" DATE,
    "sex" TEXT,
    "nationality" TEXT,
    "address" TEXT,
    "phone" TEXT,
    "email" TEXT,
    "passport_number" TEXT,
    "previous_passports" TEXT[] DEFAULT ARRAY[]::TEXT[],
    "photo" TEXT,
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "national_id" TEXT,
    "passport_issue_date" DATE,
    "passport_expiry_date" DATE,
    "email2" TEXT,
    "whatsapp" TEXT,
    "phone2" TEXT,
    "citizenship" TEXT,
    "other_citizenship" TEXT,
    "tin" TEXT,

    CONSTRAINT "profiles_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "restore_points" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "reason" TEXT NOT NULL,
    "kind" TEXT NOT NULL DEFAULT 'partial',
    "created_by" TEXT NOT NULL DEFAULT '',
    "records" INTEGER NOT NULL DEFAULT 0,
    "size" INTEGER NOT NULL DEFAULT 0,
    "data" BYTEA NOT NULL,

    CONSTRAINT "restore_points_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "stays" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "profile_id" UUID NOT NULL,
    "trip_id" UUID,
    "kind" TEXT NOT NULL DEFAULT 'Hotel',
    "name" TEXT NOT NULL,
    "country_code" CHAR(2),
    "city" TEXT,
    "address" TEXT,
    "check_in" DATE,
    "check_out" DATE,
    "booking_ref" TEXT,
    "link" TEXT,
    "rating" SMALLINT,
    "notes" TEXT,
    "file_name" TEXT,
    "mime" TEXT,
    "size" INTEGER,
    "data" BYTEA,
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "stays_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "trips" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "profile_id" UUID NOT NULL,
    "country_code" CHAR(2) NOT NULL,
    "city" TEXT,
    "departure_date" DATE NOT NULL,
    "return_date" DATE,
    "purpose" TEXT NOT NULL DEFAULT '',
    "passport_number" TEXT,
    "notes" TEXT,
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "stayed_at" TEXT,
    "stayed_address" TEXT,

    CONSTRAINT "trips_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "visa_document_uploads" (
    "visa_id" UUID NOT NULL,
    "file_name" TEXT NOT NULL,
    "mime" TEXT NOT NULL,
    "size" INTEGER NOT NULL,
    "data" BYTEA NOT NULL,
    "updated_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "visa_document_uploads_pkey" PRIMARY KEY ("visa_id")
);

-- CreateTable
CREATE TABLE "visa_documents" (
    "visa_id" UUID NOT NULL,
    "file_name" TEXT NOT NULL DEFAULT 'document',
    "mime" TEXT NOT NULL,
    "size" INTEGER NOT NULL,
    "data" BYTEA NOT NULL,
    "uploaded_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "visa_documents_pkey" PRIMARY KEY ("visa_id")
);

-- CreateTable
CREATE TABLE "visa_pages" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "visa_id" UUID NOT NULL,
    "file_name" TEXT NOT NULL,
    "mime" TEXT NOT NULL,
    "size" INTEGER NOT NULL,
    "data" BYTEA NOT NULL,
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "visa_pages_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "visas" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "profile_id" UUID NOT NULL,
    "country_code" CHAR(2) NOT NULL,
    "visa_type" TEXT NOT NULL DEFAULT '',
    "visa_number" TEXT,
    "issue_date" DATE,
    "expiry_date" DATE,
    "travel_from" DATE,
    "travel_to" DATE,
    "purpose" TEXT,
    "entries" TEXT,
    "stay_days" INTEGER,
    "issued_at" TEXT,
    "passport_number" TEXT,
    "status" TEXT,
    "notes" TEXT,
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "visa_format" TEXT,
    "countries_travelled" TEXT[] DEFAULT ARRAY[]::TEXT[],

    CONSTRAINT "visas_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "admins_email_key" ON "admins"("email");

-- CreateIndex
CREATE INDEX "boarding_profile_idx" ON "boarding_passes"("profile_id", "flight_date");

-- CreateIndex
CREATE UNIQUE INDEX "passport_documents_profile_id_passport_number_key" ON "passport_documents"("profile_id", "passport_number");

-- CreateIndex
CREATE UNIQUE INDEX "passport_pages_profile_id_passport_number_page_no_key" ON "passport_pages"("profile_id", "passport_number", "page_no");

-- CreateIndex
CREATE INDEX "restore_points_created_idx" ON "restore_points"("created_at" DESC);

-- CreateIndex
CREATE INDEX "stays_profile_idx" ON "stays"("profile_id", "check_in");

-- CreateIndex
CREATE INDEX "trips_profile_idx" ON "trips"("profile_id", "departure_date");

-- CreateIndex
CREATE INDEX "visa_pages_visa_idx" ON "visa_pages"("visa_id", "created_at");

-- CreateIndex
CREATE INDEX "visas_profile_idx" ON "visas"("profile_id", "issue_date");

-- AddForeignKey
ALTER TABLE "admins" ADD CONSTRAINT "admins_profile_id_fkey" FOREIGN KEY ("profile_id") REFERENCES "profiles"("id") ON DELETE SET NULL ON UPDATE NO ACTION;

-- AddForeignKey
ALTER TABLE "boarding_passes" ADD CONSTRAINT "boarding_passes_profile_id_fkey" FOREIGN KEY ("profile_id") REFERENCES "profiles"("id") ON DELETE CASCADE ON UPDATE NO ACTION;

-- AddForeignKey
ALTER TABLE "boarding_passes" ADD CONSTRAINT "boarding_passes_trip_id_fkey" FOREIGN KEY ("trip_id") REFERENCES "trips"("id") ON DELETE SET NULL ON UPDATE NO ACTION;

-- AddForeignKey
ALTER TABLE "passport_documents" ADD CONSTRAINT "passport_documents_profile_id_fkey" FOREIGN KEY ("profile_id") REFERENCES "profiles"("id") ON DELETE CASCADE ON UPDATE NO ACTION;

-- AddForeignKey
ALTER TABLE "passport_pages" ADD CONSTRAINT "passport_pages_profile_id_fkey" FOREIGN KEY ("profile_id") REFERENCES "profiles"("id") ON DELETE CASCADE ON UPDATE NO ACTION;

-- AddForeignKey
ALTER TABLE "password_resets" ADD CONSTRAINT "password_resets_admin_id_fkey" FOREIGN KEY ("admin_id") REFERENCES "admins"("id") ON DELETE CASCADE ON UPDATE NO ACTION;

-- AddForeignKey
ALTER TABLE "stays" ADD CONSTRAINT "stays_profile_id_fkey" FOREIGN KEY ("profile_id") REFERENCES "profiles"("id") ON DELETE CASCADE ON UPDATE NO ACTION;

-- AddForeignKey
ALTER TABLE "stays" ADD CONSTRAINT "stays_trip_id_fkey" FOREIGN KEY ("trip_id") REFERENCES "trips"("id") ON DELETE SET NULL ON UPDATE NO ACTION;

-- AddForeignKey
ALTER TABLE "trips" ADD CONSTRAINT "trips_profile_id_fkey" FOREIGN KEY ("profile_id") REFERENCES "profiles"("id") ON DELETE CASCADE ON UPDATE NO ACTION;

-- AddForeignKey
ALTER TABLE "visa_document_uploads" ADD CONSTRAINT "visa_document_uploads_visa_id_fkey" FOREIGN KEY ("visa_id") REFERENCES "visas"("id") ON DELETE CASCADE ON UPDATE NO ACTION;

-- AddForeignKey
ALTER TABLE "visa_documents" ADD CONSTRAINT "visa_documents_visa_id_fkey" FOREIGN KEY ("visa_id") REFERENCES "visas"("id") ON DELETE CASCADE ON UPDATE NO ACTION;

-- AddForeignKey
ALTER TABLE "visa_pages" ADD CONSTRAINT "visa_pages_visa_id_fkey" FOREIGN KEY ("visa_id") REFERENCES "visas"("id") ON DELETE CASCADE ON UPDATE NO ACTION;

-- AddForeignKey
ALTER TABLE "visas" ADD CONSTRAINT "visas_profile_id_fkey" FOREIGN KEY ("profile_id") REFERENCES "profiles"("id") ON DELETE CASCADE ON UPDATE NO ACTION;
