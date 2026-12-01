CREATE TABLE "notification" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"user_id" text NOT NULL,
	"kind" text NOT NULL,
	"title" text NOT NULL,
	"body" text DEFAULT '' NOT NULL,
	"href" text NOT NULL,
	"item_ids" jsonb DEFAULT '[]'::jsonb NOT NULL,
	"read_at" timestamp with time zone,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "notification_user_id_id_unique" UNIQUE("user_id","id"),
	CONSTRAINT "notification_kind_check" CHECK (char_length("notification"."kind") between 1 and 40),
	CONSTRAINT "notification_title_check" CHECK (char_length("notification"."title") between 1 and 120),
	CONSTRAINT "notification_body_check" CHECK (char_length("notification"."body") <= 1000),
	CONSTRAINT "notification_href_check" CHECK ("notification"."href" like '/%' and char_length("notification"."href") <= 300)
);
--> statement-breakpoint
CREATE TABLE "notification_delivery" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"user_id" text NOT NULL,
	"channel" text NOT NULL,
	"kind" text NOT NULL,
	"notification_ids" jsonb DEFAULT '[]'::jsonb NOT NULL,
	"status" text NOT NULL,
	"attempts" integer DEFAULT 1 NOT NULL,
	"error_code" text,
	"provider_message_id" text,
	"sent_at" timestamp with time zone,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "notification_delivery_channel_check" CHECK ("notification_delivery"."channel" in ('telegram', 'email', 'fake')),
	CONSTRAINT "notification_delivery_kind_check" CHECK ("notification_delivery"."kind" in ('digest', 'link_confirm')),
	CONSTRAINT "notification_delivery_status_check" CHECK ("notification_delivery"."status" in ('sent', 'failed', 'skipped'))
);
--> statement-breakpoint
CREATE TABLE "notify_channel" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"user_id" text NOT NULL,
	"channel" text NOT NULL,
	"next_digest_at" timestamp with time zone,
	"sent_through" timestamp with time zone,
	"sent_day" date,
	"sent_today" integer DEFAULT 0 NOT NULL,
	"last_sent_at" timestamp with time zone,
	"last_error_code" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "notify_channel_user_channel_unique" UNIQUE("user_id","channel"),
	CONSTRAINT "notify_channel_channel_check" CHECK ("notify_channel"."channel" in ('telegram', 'email', 'fake'))
);
--> statement-breakpoint
CREATE TABLE "telegram_link" (
	"user_id" text PRIMARY KEY NOT NULL,
	"status" text DEFAULT 'pending' NOT NULL,
	"chat_id" text,
	"code_hash" text,
	"code_expires_at" timestamp with time zone,
	"linked_at" timestamp with time zone,
	"last_error_code" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "telegram_link_status_check" CHECK ("telegram_link"."status" in ('pending', 'linked', 'blocked', 'unlinked'))
);
--> statement-breakpoint
ALTER TABLE "notification" ADD CONSTRAINT "notification_user_id_user_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."user"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "notification_delivery" ADD CONSTRAINT "notification_delivery_user_id_user_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."user"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "notify_channel" ADD CONSTRAINT "notify_channel_user_id_user_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."user"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "telegram_link" ADD CONSTRAINT "telegram_link_user_id_user_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."user"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "notification_user_read_created_idx" ON "notification" USING btree ("user_id","read_at","created_at");--> statement-breakpoint
CREATE INDEX "notification_delivery_user_channel_idx" ON "notification_delivery" USING btree ("user_id","channel","created_at");--> statement-breakpoint
CREATE INDEX "notify_channel_due_idx" ON "notify_channel" USING btree ("next_digest_at");--> statement-breakpoint
CREATE UNIQUE INDEX "telegram_link_chat_id_unique" ON "telegram_link" USING btree ("chat_id") WHERE "telegram_link"."chat_id" is not null;--> statement-breakpoint
CREATE INDEX "telegram_link_code_hash_idx" ON "telegram_link" USING btree ("code_hash") WHERE "telegram_link"."code_hash" is not null;