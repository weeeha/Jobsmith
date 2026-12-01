ALTER TABLE "artifact" ADD COLUMN "refresh_requested_at" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "artifact" ADD COLUMN "refresh_note" text;--> statement-breakpoint
ALTER TABLE "artifact" ADD CONSTRAINT "artifact_refresh_note_check" CHECK ("artifact"."refresh_note" is null or char_length("artifact"."refresh_note") <= 500);