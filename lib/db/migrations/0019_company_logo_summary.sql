ALTER TABLE "asset" DROP CONSTRAINT "asset_kind_check";--> statement-breakpoint
ALTER TABLE "company" ADD COLUMN "summary" text;--> statement-breakpoint
ALTER TABLE "company" ADD COLUMN "logo_asset_id" uuid;--> statement-breakpoint
ALTER TABLE "company" ADD CONSTRAINT "company_logo_asset_id_asset_id_fk" FOREIGN KEY ("logo_asset_id") REFERENCES "public"."asset"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "company" ADD CONSTRAINT "company_summary_length_check" CHECK (char_length("company"."summary") <= 160);--> statement-breakpoint
ALTER TABLE "asset" ADD CONSTRAINT "asset_kind_check" CHECK ("asset"."kind" in ('tts_segment', 'recording', 'logo', 'other'));