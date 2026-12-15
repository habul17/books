CREATE TYPE "public"."business_kind" AS ENUM('parts', 'tea');--> statement-breakpoint
ALTER TABLE "customers" ADD COLUMN "area" text;--> statement-breakpoint
ALTER TABLE "customers" ADD COLUMN "next_due_date" date;--> statement-breakpoint
ALTER TABLE "organizations" ADD COLUMN "kind" "business_kind" DEFAULT 'parts' NOT NULL;--> statement-breakpoint
CREATE INDEX "customers_area_idx" ON "customers" USING btree (lower("area"));--> statement-breakpoint
-- Every extra business made so far is the tea business; the main one stays "parts".
UPDATE "organizations" SET "kind" = 'tea' WHERE "db_name" IS NOT NULL;
