ALTER TABLE "profile" ADD COLUMN "documents" jsonb DEFAULT '{}'::jsonb NOT NULL;--> statement-breakpoint
ALTER TABLE "artifact" ADD COLUMN "source_body_md" text;