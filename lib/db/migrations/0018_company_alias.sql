CREATE TABLE "company_alias" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"user_id" text NOT NULL,
	"company_id" uuid NOT NULL,
	"name" text NOT NULL,
	"name_key" text NOT NULL,
	"source" text NOT NULL,
	"merged_company_id" uuid,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "company_alias_user_name_key_unique" UNIQUE("user_id","name_key"),
	CONSTRAINT "company_alias_source_check" CHECK ("company_alias"."source" in ('rename', 'merge'))
);
--> statement-breakpoint
ALTER TABLE "event" DROP CONSTRAINT "event_kind_check";--> statement-breakpoint
ALTER TABLE "company_alias" ADD CONSTRAINT "company_alias_user_id_user_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."user"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "company_alias" ADD CONSTRAINT "company_alias_company_fk" FOREIGN KEY ("user_id","company_id") REFERENCES "public"."company"("user_id","id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "company_alias_user_id_idx" ON "company_alias" USING btree ("user_id");--> statement-breakpoint
ALTER TABLE "event" ADD CONSTRAINT "event_kind_check" CHECK ("event"."kind" in ('created', 'stage_moved', 'closed', 'reopened', 'note', 'interview_scheduled', 'document_sent', 'artifact_pushed', 'next_action_done', 'prep_drilled', 'artifact_generated', 'research_acknowledged', 'posting_gone', 'company_merged'));