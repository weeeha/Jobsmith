CREATE TABLE "illustration_run" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"user_id" text NOT NULL,
	"kind" text NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "illustration_run_kind_check" CHECK ("illustration_run"."kind" in ('job', 'character'))
);
--> statement-breakpoint
CREATE TABLE "job_illustration" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"user_id" text NOT NULL,
	"opportunity_id" uuid NOT NULL,
	"scene" jsonb,
	"style" text NOT NULL,
	"status" text DEFAULT 'pending' NOT NULL,
	"started_at" timestamp with time zone NOT NULL,
	"image" "bytea",
	"model_id" text,
	"error" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "job_illustration_opportunity_style_unique" UNIQUE("opportunity_id","style"),
	CONSTRAINT "job_illustration_style_check" CHECK ("job_illustration"."style" in ('card', 'comic', 'gpt', 'collage', 'surreal')),
	CONSTRAINT "job_illustration_status_check" CHECK ("job_illustration"."status" in ('pending', 'done', 'failed'))
);
--> statement-breakpoint
CREATE TABLE "user_character" (
	"user_id" text NOT NULL,
	"family" text NOT NULL,
	"status" text DEFAULT 'pending' NOT NULL,
	"started_at" timestamp with time zone NOT NULL,
	"image" "bytea",
	"accepted" boolean DEFAULT false NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "user_character_pk" PRIMARY KEY("user_id","family"),
	CONSTRAINT "user_character_family_check" CHECK ("user_character"."family" in ('card', 'comic', 'surreal', 'gpt')),
	CONSTRAINT "user_character_status_check" CHECK ("user_character"."status" in ('pending', 'done', 'failed'))
);
--> statement-breakpoint
CREATE TABLE "user_character_photo" (
	"user_id" text PRIMARY KEY NOT NULL,
	"image" "bytea" NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "opportunity" ADD COLUMN "illustration_style" text;--> statement-breakpoint
ALTER TABLE "illustration_run" ADD CONSTRAINT "illustration_run_user_id_user_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."user"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "job_illustration" ADD CONSTRAINT "job_illustration_user_id_user_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."user"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "job_illustration" ADD CONSTRAINT "job_illustration_opportunity_fk" FOREIGN KEY ("user_id","opportunity_id") REFERENCES "public"."opportunity"("user_id","id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "user_character" ADD CONSTRAINT "user_character_user_id_user_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."user"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "user_character_photo" ADD CONSTRAINT "user_character_photo_user_id_user_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."user"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "illustration_run_user_created_idx" ON "illustration_run" USING btree ("user_id","created_at");--> statement-breakpoint
CREATE INDEX "job_illustration_user_created_idx" ON "job_illustration" USING btree ("user_id","created_at");--> statement-breakpoint
ALTER TABLE "opportunity" ADD CONSTRAINT "opportunity_illustration_style_check" CHECK ("opportunity"."illustration_style" is null or "opportunity"."illustration_style" in ('card', 'comic', 'gpt', 'collage', 'surreal'));