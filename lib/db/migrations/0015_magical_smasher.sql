CREATE TABLE "feed_item" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"user_id" text NOT NULL,
	"source_id" uuid NOT NULL,
	"company_id" uuid,
	"external_id" text NOT NULL,
	"url" text NOT NULL,
	"company_name" text NOT NULL,
	"role_title" text NOT NULL,
	"location" text,
	"work_mode" text,
	"comp_min" integer,
	"comp_max" integer,
	"comp_currency" text,
	"posted_at" timestamp with time zone,
	"posting_md" text,
	"listing_hash" text NOT NULL,
	"body_hash" text,
	"dedupe_hash" text NOT NULL,
	"duplicate_of_id" uuid,
	"opportunity_id" uuid,
	"state" text DEFAULT 'new' NOT NULL,
	"state_changed_at" timestamp with time zone DEFAULT now() NOT NULL,
	"filter_pass" boolean DEFAULT true NOT NULL,
	"filter_failed" text[] DEFAULT '{}'::text[] NOT NULL,
	"fit_status" text DEFAULT 'none' NOT NULL,
	"fit_score" integer,
	"fit" jsonb,
	"detail_fetched_at" timestamp with time zone,
	"detail_attempts" integer DEFAULT 0 NOT NULL,
	"first_seen_at" timestamp with time zone DEFAULT now() NOT NULL,
	"last_seen_at" timestamp with time zone DEFAULT now() NOT NULL,
	"changed_at" timestamp with time zone,
	"gone_at" timestamp with time zone,
	"missing_scans" integer DEFAULT 0 NOT NULL,
	"notified_at" timestamp with time zone,
	"attribution" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "feed_item_user_id_id_unique" UNIQUE("user_id","id"),
	CONSTRAINT "feed_item_source_external_unique" UNIQUE("source_id","external_id"),
	CONSTRAINT "feed_item_state_check" CHECK ("feed_item"."state" in ('new', 'seen', 'saved', 'dismissed', 'expired')),
	CONSTRAINT "feed_item_fit_status_check" CHECK ("feed_item"."fit_status" in ('none', 'pending', 'done', 'failed', 'capped')),
	CONSTRAINT "feed_item_work_mode_check" CHECK ("feed_item"."work_mode" in ('remote', 'hybrid', 'onsite')),
	CONSTRAINT "feed_item_fit_score_check" CHECK ("feed_item"."fit_score" is null or ("feed_item"."fit_score" >= 0 and "feed_item"."fit_score" <= 100)),
	CONSTRAINT "feed_item_url_check" CHECK ("feed_item"."url" like 'http://%' or "feed_item"."url" like 'https://%'),
	CONSTRAINT "feed_item_lengths_check" CHECK (char_length("feed_item"."external_id") <= 200 and char_length("feed_item"."url") <= 2048 and char_length("feed_item"."company_name") <= 200 and char_length("feed_item"."role_title") <= 200 and ("feed_item"."location" is null or char_length("feed_item"."location") <= 200)),
	CONSTRAINT "feed_item_posting_check" CHECK ("feed_item"."posting_md" is null or char_length("feed_item"."posting_md") <= 40000)
);
--> statement-breakpoint
CREATE TABLE "feed_source" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"user_id" text NOT NULL,
	"kind" text NOT NULL,
	"company_id" uuid,
	"label" text,
	"url" text,
	"params" jsonb DEFAULT '{}'::jsonb NOT NULL,
	"enabled" boolean DEFAULT true NOT NULL,
	"snoozed_until" timestamp with time zone,
	"interval_hours" integer DEFAULT 6 NOT NULL,
	"next_scan_at" timestamp with time zone DEFAULT now() NOT NULL,
	"lease_until" timestamp with time zone,
	"last_scan_at" timestamp with time zone,
	"last_success_at" timestamp with time zone,
	"health" text DEFAULT 'ok' NOT NULL,
	"error_code" text,
	"consecutive_failures" integer DEFAULT 0 NOT NULL,
	"etag" text,
	"last_modified" text,
	"robots_checked_at" timestamp with time zone,
	"robots_allowed" boolean,
	"listed_count" integer DEFAULT 0 NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "feed_source_user_id_id_unique" UNIQUE("user_id","id"),
	CONSTRAINT "feed_source_kind_check" CHECK ("feed_source"."kind" in ('company', 'rss', 'remotive', 'remoteok')),
	CONSTRAINT "feed_source_company_check" CHECK (("feed_source"."kind" = 'company') = ("feed_source"."company_id" is not null)),
	CONSTRAINT "feed_source_interval_check" CHECK ("feed_source"."interval_hours" in (3, 6, 12, 24)),
	CONSTRAINT "feed_source_health_check" CHECK ("feed_source"."health" in ('ok', 'warning', 'failing', 'unsupported')),
	CONSTRAINT "feed_source_label_check" CHECK ("feed_source"."label" is null or char_length("feed_source"."label") <= 80)
);
--> statement-breakpoint
CREATE TABLE "scan_run" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"user_id" text NOT NULL,
	"source_id" uuid NOT NULL,
	"trigger" text NOT NULL,
	"started_at" timestamp with time zone NOT NULL,
	"ended_at" timestamp with time zone,
	"outcome" text NOT NULL,
	"error_code" text,
	"requests" integer DEFAULT 0 NOT NULL,
	"listed" integer DEFAULT 0 NOT NULL,
	"new_items" integer DEFAULT 0 NOT NULL,
	"changed_items" integer DEFAULT 0 NOT NULL,
	"missing_items" integer DEFAULT 0 NOT NULL,
	"expired_items" integer DEFAULT 0 NOT NULL,
	"filtered_out" integer DEFAULT 0 NOT NULL,
	"details" integer DEFAULT 0 NOT NULL,
	"ms" integer DEFAULT 0 NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "scan_run_trigger_check" CHECK ("scan_run"."trigger" in ('cron', 'command', 'home', 'manual', 'first')),
	CONSTRAINT "scan_run_outcome_check" CHECK ("scan_run"."outcome" in ('ok', 'partial', 'not_modified', 'failed', 'unsupported', 'skipped'))
);
--> statement-breakpoint
ALTER TABLE "event" DROP CONSTRAINT "event_kind_check";--> statement-breakpoint
ALTER TABLE "profile" ADD COLUMN "feed" jsonb DEFAULT '{}'::jsonb NOT NULL;--> statement-breakpoint
ALTER TABLE "profile" ADD COLUMN "feed_score_day" date;--> statement-breakpoint
ALTER TABLE "profile" ADD COLUMN "feed_score_count" integer DEFAULT 0 NOT NULL;--> statement-breakpoint
ALTER TABLE "company" ADD COLUMN "ats_region" text DEFAULT 'us' NOT NULL;--> statement-breakpoint
ALTER TABLE "feed_item" ADD CONSTRAINT "feed_item_user_id_user_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."user"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "feed_item" ADD CONSTRAINT "feed_item_company_id_company_id_fk" FOREIGN KEY ("company_id") REFERENCES "public"."company"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "feed_item" ADD CONSTRAINT "feed_item_duplicate_of_id_feed_item_id_fk" FOREIGN KEY ("duplicate_of_id") REFERENCES "public"."feed_item"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "feed_item" ADD CONSTRAINT "feed_item_opportunity_id_opportunity_id_fk" FOREIGN KEY ("opportunity_id") REFERENCES "public"."opportunity"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "feed_item" ADD CONSTRAINT "feed_item_source_fk" FOREIGN KEY ("user_id","source_id") REFERENCES "public"."feed_source"("user_id","id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "feed_source" ADD CONSTRAINT "feed_source_user_id_user_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."user"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "feed_source" ADD CONSTRAINT "feed_source_company_fk" FOREIGN KEY ("user_id","company_id") REFERENCES "public"."company"("user_id","id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "scan_run" ADD CONSTRAINT "scan_run_user_id_user_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."user"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "scan_run" ADD CONSTRAINT "scan_run_source_fk" FOREIGN KEY ("user_id","source_id") REFERENCES "public"."feed_source"("user_id","id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "feed_item_user_state_seen_idx" ON "feed_item" USING btree ("user_id","state","first_seen_at");--> statement-breakpoint
CREATE INDEX "feed_item_user_dedupe_idx" ON "feed_item" USING btree ("user_id","dedupe_hash");--> statement-breakpoint
CREATE INDEX "feed_item_pending_idx" ON "feed_item" USING btree ("user_id","fit_status") WHERE "feed_item"."fit_status" = 'pending';--> statement-breakpoint
CREATE UNIQUE INDEX "feed_source_user_company_unique" ON "feed_source" USING btree ("user_id","company_id") WHERE "feed_source"."company_id" is not null;--> statement-breakpoint
CREATE INDEX "feed_source_due_idx" ON "feed_source" USING btree ("next_scan_at") WHERE "feed_source"."enabled";--> statement-breakpoint
CREATE INDEX "scan_run_source_started_idx" ON "scan_run" USING btree ("source_id","started_at");--> statement-breakpoint
ALTER TABLE "company" ADD CONSTRAINT "company_ats_region_check" CHECK ("company"."ats_region" in ('us', 'eu'));--> statement-breakpoint
ALTER TABLE "event" ADD CONSTRAINT "event_kind_check" CHECK ("event"."kind" in ('created', 'stage_moved', 'closed', 'reopened', 'note', 'interview_scheduled', 'document_sent', 'artifact_pushed', 'next_action_done', 'prep_drilled', 'artifact_generated', 'research_acknowledged', 'posting_gone'));