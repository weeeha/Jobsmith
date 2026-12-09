CREATE TABLE "message" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"user_id" text NOT NULL,
	"opportunity_id" uuid NOT NULL,
	"person_id" uuid,
	"direction" text NOT NULL,
	"channel" text NOT NULL,
	"counterpart" text NOT NULL,
	"subject" text,
	"body_md" text NOT NULL,
	"sent_at" timestamp with time zone NOT NULL,
	"source" text NOT NULL,
	"external_id" text,
	"thread_key" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "message_direction_check" CHECK ("message"."direction" in ('in', 'out')),
	CONSTRAINT "message_channel_check" CHECK ("message"."channel" in ('email', 'linkedin', 'phone', 'other')),
	CONSTRAINT "message_source_check" CHECK ("message"."source" in ('manual', 'claude')),
	CONSTRAINT "message_body_length_check" CHECK (char_length("message"."body_md") <= 100000)
);
--> statement-breakpoint
ALTER TABLE "message" ADD CONSTRAINT "message_user_id_user_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."user"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "message" ADD CONSTRAINT "message_person_id_person_id_fk" FOREIGN KEY ("person_id") REFERENCES "public"."person"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "message" ADD CONSTRAINT "message_opportunity_fk" FOREIGN KEY ("user_id","opportunity_id") REFERENCES "public"."opportunity"("user_id","id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "message_user_opportunity_sent_idx" ON "message" USING btree ("user_id","opportunity_id","sent_at" DESC NULLS LAST);--> statement-breakpoint
CREATE UNIQUE INDEX "message_external_id_uq" ON "message" USING btree ("user_id","opportunity_id","external_id") WHERE "message"."external_id" is not null;