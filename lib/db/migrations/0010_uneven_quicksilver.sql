CREATE TABLE "generation" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"user_id" text NOT NULL,
	"task" text NOT NULL,
	"runner" text DEFAULT 'app' NOT NULL,
	"opportunity_id" uuid,
	"stage_id" uuid,
	"status" text DEFAULT 'running' NOT NULL,
	"input_hash" text DEFAULT '' NOT NULL,
	"inputs" jsonb DEFAULT '{}'::jsonb NOT NULL,
	"credits" integer DEFAULT 0 NOT NULL,
	"artifact_id" uuid,
	"artifact_key" text,
	"model_id" text,
	"input_tokens" integer,
	"output_tokens" integer,
	"ms" integer,
	"error_code" text,
	"warnings" jsonb DEFAULT '[]'::jsonb NOT NULL,
	"output" jsonb,
	"retry_of" uuid,
	"started_at" timestamp with time zone DEFAULT now() NOT NULL,
	"finished_at" timestamp with time zone,
	CONSTRAINT "generation_task_check" CHECK ("generation"."task" in ('extract_resume', 'fit_brief', 'tailored_cv', 'cover_letter', 'question_bank')),
	CONSTRAINT "generation_status_check" CHECK ("generation"."status" in ('running', 'done', 'failed')),
	CONSTRAINT "generation_runner_check" CHECK ("generation"."runner" in ('app'))
);
--> statement-breakpoint
ALTER TABLE "profile" ADD COLUMN "onboarded_at" timestamp with time zone;--> statement-breakpoint
UPDATE "profile" SET "onboarded_at" = now();--> statement-breakpoint
ALTER TABLE "generation" ADD CONSTRAINT "generation_user_id_user_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."user"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "generation" ADD CONSTRAINT "generation_opportunity_id_opportunity_id_fk" FOREIGN KEY ("opportunity_id") REFERENCES "public"."opportunity"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "generation" ADD CONSTRAINT "generation_stage_id_stage_id_fk" FOREIGN KEY ("stage_id") REFERENCES "public"."stage"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "generation" ADD CONSTRAINT "generation_artifact_id_artifact_id_fk" FOREIGN KEY ("artifact_id") REFERENCES "public"."artifact"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "generation" ADD CONSTRAINT "generation_retry_of_generation_id_fk" FOREIGN KEY ("retry_of") REFERENCES "public"."generation"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "generation_user_status_idx" ON "generation" USING btree ("user_id","status");--> statement-breakpoint
CREATE INDEX "generation_user_task_created_idx" ON "generation" USING btree ("user_id","task","started_at");--> statement-breakpoint
CREATE INDEX "generation_opportunity_idx" ON "generation" USING btree ("opportunity_id");