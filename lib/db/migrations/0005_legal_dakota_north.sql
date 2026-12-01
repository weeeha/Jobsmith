CREATE TABLE "illustration_run" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"user_id" text NOT NULL,
	"kind" text NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "illustration_run_kind_check" CHECK ("illustration_run"."kind" in ('job', 'character'))
);
--> statement-breakpoint
ALTER TABLE "illustration_run" ADD CONSTRAINT "illustration_run_user_id_user_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."user"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "illustration_run_user_created_idx" ON "illustration_run" USING btree ("user_id","created_at");