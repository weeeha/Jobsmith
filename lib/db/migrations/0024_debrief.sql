CREATE TABLE "asked_question" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"user_id" text NOT NULL,
	"opportunity_id" uuid NOT NULL,
	"stage_id" uuid,
	"debrief_id" uuid,
	"suggestion_id" uuid,
	"question_key" text NOT NULL,
	"asked_text" text NOT NULL,
	"outcome" text NOT NULL,
	"asked_at" timestamp with time zone NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "asked_question_user_id_id_unique" UNIQUE("user_id","id"),
	CONSTRAINT "asked_question_round_key_unique" UNIQUE("opportunity_id","stage_id","question_key"),
	CONSTRAINT "asked_question_text_check" CHECK (char_length("asked_question"."asked_text") <= 300),
	CONSTRAINT "asked_question_outcome_check" CHECK ("asked_question"."outcome" in ('held', 'wobbled', 'missed', 'unclear'))
);
--> statement-breakpoint
CREATE TABLE "debrief" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"user_id" text NOT NULL,
	"opportunity_id" uuid NOT NULL,
	"stage_id" uuid,
	"artifact_key" text NOT NULL,
	"artifact_id" uuid,
	"artifact_version" integer,
	"input" text NOT NULL,
	"analyzer" text,
	"status" text DEFAULT 'ready' NOT NULL,
	"error_code" text,
	"occurred_at" timestamp with time zone NOT NULL,
	"rating" smallint,
	"notes_chars" integer DEFAULT 0 NOT NULL,
	"transcript_chars" integer DEFAULT 0 NOT NULL,
	"truncated" boolean DEFAULT false NOT NULL,
	"reviewed_at" timestamp with time zone,
	"applied_at" timestamp with time zone,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "debrief_user_id_id_unique" UNIQUE("user_id","id"),
	CONSTRAINT "debrief_input_check" CHECK ("debrief"."input" in ('form', 'text', 'audio', 'push')),
	CONSTRAINT "debrief_analyzer_check" CHECK ("debrief"."analyzer" is null or "debrief"."analyzer" in ('parser', 'model')),
	CONSTRAINT "debrief_status_check" CHECK ("debrief"."status" in ('uploading', 'transcribing', 'ready', 'analyzing', 'failed')),
	CONSTRAINT "debrief_rating_check" CHECK ("debrief"."rating" is null or "debrief"."rating" between 1 and 5)
);
--> statement-breakpoint
CREATE TABLE "debrief_suggestion" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"user_id" text NOT NULL,
	"debrief_id" uuid NOT NULL,
	"opportunity_id" uuid NOT NULL,
	"stage_id" uuid,
	"position" integer NOT NULL,
	"kind" text NOT NULL,
	"analyzer" text NOT NULL,
	"payload" jsonb NOT NULL,
	"edited_payload" jsonb,
	"quote" text,
	"warnings" jsonb DEFAULT '[]'::jsonb NOT NULL,
	"question_key" text,
	"fingerprint" text NOT NULL,
	"status" text DEFAULT 'pending' NOT NULL,
	"decided_at" timestamp with time zone,
	"applied_at" timestamp with time zone,
	"apply_error" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "debrief_suggestion_user_id_id_unique" UNIQUE("user_id","id"),
	CONSTRAINT "debrief_suggestion_debrief_position_unique" UNIQUE("debrief_id","position"),
	CONSTRAINT "debrief_suggestion_kind_check" CHECK ("debrief_suggestion"."kind" in ('asked', 'library', 'follow_up', 'outcome', 'pipeline')),
	CONSTRAINT "debrief_suggestion_analyzer_check" CHECK ("debrief_suggestion"."analyzer" in ('form', 'parser', 'model')),
	CONSTRAINT "debrief_suggestion_status_check" CHECK ("debrief_suggestion"."status" in ('pending', 'accepted', 'rejected', 'superseded')),
	CONSTRAINT "debrief_suggestion_quote_check" CHECK ("debrief_suggestion"."quote" is null or char_length("debrief_suggestion"."quote") <= 240),
	CONSTRAINT "debrief_suggestion_fingerprint_check" CHECK ("debrief_suggestion"."fingerprint" ~ '^[0-9a-f]{16}$'),
	CONSTRAINT "debrief_suggestion_apply_error_check" CHECK ("debrief_suggestion"."apply_error" is null or "debrief_suggestion"."apply_error" in ('stage_gone', 'closed', 'bank_gone', 'invalid'))
);
--> statement-breakpoint
ALTER TABLE "event" DROP CONSTRAINT "event_kind_check";--> statement-breakpoint
ALTER TABLE "asked_question" ADD CONSTRAINT "asked_question_user_id_user_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."user"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "asked_question" ADD CONSTRAINT "asked_question_stage_id_stage_id_fk" FOREIGN KEY ("stage_id") REFERENCES "public"."stage"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "asked_question" ADD CONSTRAINT "asked_question_debrief_id_debrief_id_fk" FOREIGN KEY ("debrief_id") REFERENCES "public"."debrief"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "asked_question" ADD CONSTRAINT "asked_question_suggestion_id_debrief_suggestion_id_fk" FOREIGN KEY ("suggestion_id") REFERENCES "public"."debrief_suggestion"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "asked_question" ADD CONSTRAINT "asked_question_opportunity_fk" FOREIGN KEY ("user_id","opportunity_id") REFERENCES "public"."opportunity"("user_id","id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "debrief" ADD CONSTRAINT "debrief_user_id_user_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."user"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "debrief" ADD CONSTRAINT "debrief_stage_id_stage_id_fk" FOREIGN KEY ("stage_id") REFERENCES "public"."stage"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "debrief" ADD CONSTRAINT "debrief_opportunity_fk" FOREIGN KEY ("user_id","opportunity_id") REFERENCES "public"."opportunity"("user_id","id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "debrief" ADD CONSTRAINT "debrief_artifact_fk" FOREIGN KEY ("user_id","artifact_id") REFERENCES "public"."artifact"("user_id","id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "debrief_suggestion" ADD CONSTRAINT "debrief_suggestion_user_id_user_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."user"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "debrief_suggestion" ADD CONSTRAINT "debrief_suggestion_stage_id_stage_id_fk" FOREIGN KEY ("stage_id") REFERENCES "public"."stage"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "debrief_suggestion" ADD CONSTRAINT "debrief_suggestion_debrief_fk" FOREIGN KEY ("user_id","debrief_id") REFERENCES "public"."debrief"("user_id","id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "debrief_suggestion" ADD CONSTRAINT "debrief_suggestion_opportunity_fk" FOREIGN KEY ("user_id","opportunity_id") REFERENCES "public"."opportunity"("user_id","id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "asked_question_user_key_idx" ON "asked_question" USING btree ("user_id","question_key");--> statement-breakpoint
CREATE INDEX "asked_question_user_opportunity_idx" ON "asked_question" USING btree ("user_id","opportunity_id");--> statement-breakpoint
CREATE UNIQUE INDEX "debrief_artifact_unique" ON "debrief" USING btree ("artifact_id") WHERE "debrief"."artifact_id" is not null;--> statement-breakpoint
CREATE INDEX "debrief_user_opportunity_idx" ON "debrief" USING btree ("user_id","opportunity_id");--> statement-breakpoint
CREATE INDEX "debrief_user_status_idx" ON "debrief" USING btree ("user_id","status");--> statement-breakpoint
CREATE INDEX "debrief_suggestion_fingerprint_idx" ON "debrief_suggestion" USING btree ("user_id","opportunity_id","fingerprint");--> statement-breakpoint
CREATE INDEX "debrief_suggestion_user_status_idx" ON "debrief_suggestion" USING btree ("user_id","status");--> statement-breakpoint
ALTER TABLE "event" ADD CONSTRAINT "event_kind_check" CHECK ("event"."kind" in ('created', 'stage_moved', 'closed', 'reopened', 'note', 'interview_scheduled', 'document_sent', 'artifact_pushed', 'next_action_done', 'prep_drilled', 'artifact_generated', 'research_acknowledged', 'posting_gone', 'company_merged', 'debrief_applied'));