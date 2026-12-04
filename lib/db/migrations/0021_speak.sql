CREATE TABLE "speak_check" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"user_id" text NOT NULL,
	"item_key" text NOT NULL,
	"checked_at" timestamp with time zone NOT NULL,
	CONSTRAINT "speak_check_user_key_unique" UNIQUE("user_id","item_key")
);
--> statement-breakpoint
CREATE TABLE "speak_item" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"user_id" text NOT NULL,
	"opportunity_id" uuid NOT NULL,
	"artifact_id" uuid NOT NULL,
	"artifact_key" text NOT NULL,
	"artifact_version" integer NOT NULL,
	"kind" text NOT NULL,
	"group_name" text,
	"position" integer NOT NULL,
	"text" text NOT NULL,
	"detail" text,
	"note" text,
	"item_key" text NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "speak_item_artifact_position_unique" UNIQUE("artifact_id","position"),
	CONSTRAINT "speak_item_kind_check" CHECK ("speak_item"."kind" in ('word', 'phrase', 'fix'))
);
--> statement-breakpoint
ALTER TABLE "artifact" DROP CONSTRAINT "artifact_kind_check";--> statement-breakpoint
ALTER TABLE "speak_check" ADD CONSTRAINT "speak_check_user_id_user_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."user"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "speak_item" ADD CONSTRAINT "speak_item_user_id_user_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."user"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "speak_item" ADD CONSTRAINT "speak_item_artifact_fk" FOREIGN KEY ("user_id","artifact_id") REFERENCES "public"."artifact"("user_id","id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "speak_item" ADD CONSTRAINT "speak_item_opportunity_fk" FOREIGN KEY ("user_id","opportunity_id") REFERENCES "public"."opportunity"("user_id","id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "speak_item_user_key_idx" ON "speak_item" USING btree ("user_id","item_key");--> statement-breakpoint
CREATE INDEX "speak_item_job_key_idx" ON "speak_item" USING btree ("user_id","opportunity_id","artifact_key");--> statement-breakpoint
ALTER TABLE "artifact" ADD CONSTRAINT "artifact_kind_check" CHECK ("artifact"."kind" in ('research', 'fit_brief', 'people_notes', 'cv', 'cover_letter', 'message_draft', 'question_bank', 'call_card', 'pitch', 'glossary', 'debrief', 'speaking_sheet', 'other'));