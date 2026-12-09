ALTER TABLE "company" ADD COLUMN "review_summary_md" text;--> statement-breakpoint
ALTER TABLE "company" ADD COLUMN "review_rating" numeric(2, 1);--> statement-breakpoint
ALTER TABLE "company" ADD COLUMN "review_source" text;--> statement-breakpoint
ALTER TABLE "company" ADD COLUMN "review_checked_at" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "company" ADD CONSTRAINT "company_review_rating_check" CHECK ("company"."review_rating" between 1 and 5);--> statement-breakpoint
ALTER TABLE "company" ADD CONSTRAINT "company_review_source_length_check" CHECK (char_length("company"."review_source") <= 120);