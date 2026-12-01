ALTER TABLE "profile" ADD COLUMN "pack_id" text DEFAULT 'product-design' NOT NULL;--> statement-breakpoint
ALTER TABLE "profile" ADD COLUMN "pack_version" integer DEFAULT 1 NOT NULL;--> statement-breakpoint
ALTER TABLE "profile" ADD CONSTRAINT "profile_pack_id_format" CHECK ("profile"."pack_id" ~ '^[a-z0-9]+(-[a-z0-9]+)*$' and char_length("profile"."pack_id") between 3 and 40);--> statement-breakpoint
ALTER TABLE "profile" ADD CONSTRAINT "profile_pack_version_min" CHECK ("profile"."pack_version" >= 1);