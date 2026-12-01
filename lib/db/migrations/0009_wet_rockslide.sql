CREATE TABLE "deletion_job" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"user_id" text,
	"user_hash" text NOT NULL,
	"customer_id" text,
	"status" text DEFAULT 'pending' NOT NULL,
	"attempts" integer DEFAULT 0 NOT NULL,
	"found" jsonb DEFAULT '{}'::jsonb NOT NULL,
	"error_code" text,
	"requested_at" timestamp with time zone DEFAULT now() NOT NULL,
	"last_attempt_at" timestamp with time zone,
	"verified_at" timestamp with time zone,
	CONSTRAINT "deletion_job_status_check" CHECK ("deletion_job"."status" in ('pending', 'deleting', 'verifying', 'verified', 'failed'))
);
--> statement-breakpoint
ALTER TABLE "profile" ADD COLUMN "email_key" text;--> statement-breakpoint
ALTER TABLE "profile" ADD COLUMN "terms_version" text;--> statement-breakpoint
ALTER TABLE "profile" ADD COLUMN "terms_accepted_at" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "profile" ADD COLUMN "last_seen_on" date;--> statement-breakpoint
CREATE INDEX "deletion_job_status_idx" ON "deletion_job" USING btree ("status");--> statement-breakpoint
ALTER TABLE "profile" ADD CONSTRAINT "profile_email_key_unique" UNIQUE("email_key");