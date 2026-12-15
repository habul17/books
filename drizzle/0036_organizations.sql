CREATE TYPE "public"."gst_mode" AS ENUM('gst', 'non_gst', 'both');--> statement-breakpoint
CREATE TABLE "memberships" (
	"user_id" integer NOT NULL,
	"org_id" integer NOT NULL,
	"role" "user_role" DEFAULT 'staff' NOT NULL,
	CONSTRAINT "memberships_user_id_org_id_pk" PRIMARY KEY("user_id","org_id")
);
--> statement-breakpoint
CREATE TABLE "organizations" (
	"id" integer PRIMARY KEY GENERATED ALWAYS AS IDENTITY (sequence name "organizations_id_seq" INCREMENT BY 1 MINVALUE 1 MAXVALUE 2147483647 START WITH 1 CACHE 1),
	"name" text NOT NULL,
	"gst_mode" "gst_mode" DEFAULT 'gst' NOT NULL,
	"db_name" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "organizations_db_name_check" CHECK ("organizations"."db_name" ~ '^org_[a-z0-9_]{1,40}$')
);
--> statement-breakpoint
ALTER TABLE "memberships" ADD CONSTRAINT "memberships_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "memberships" ADD CONSTRAINT "memberships_org_id_organizations_id_fk" FOREIGN KEY ("org_id") REFERENCES "public"."organizations"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "memberships_org_idx" ON "memberships" USING btree ("org_id");--> statement-breakpoint
CREATE UNIQUE INDEX "organizations_db_name_unique" ON "organizations" USING btree ("db_name");--> statement-breakpoint
INSERT INTO "organizations" ("name", "gst_mode", "db_name")
SELECT coalesce((SELECT nullif(trim("value" ->> 'name'), '') FROM "settings" WHERE "key" = 'business'), 'Main business'), 'gst', NULL;--> statement-breakpoint
INSERT INTO "memberships" ("user_id", "org_id", "role")
SELECT "id", (SELECT min("id") FROM "organizations"), "role" FROM "users";
