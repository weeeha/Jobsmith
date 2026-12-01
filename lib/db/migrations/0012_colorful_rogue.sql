CREATE TABLE "usage_day" (
	"day" date PRIMARY KEY NOT NULL,
	"credits" integer DEFAULT 0 NOT NULL,
	"alerted_at" timestamp with time zone
);
--> statement-breakpoint
CREATE TABLE "credit_account" (
	"user_id" text PRIMARY KEY NOT NULL,
	"allowance" integer DEFAULT 0 NOT NULL,
	"bonus" integer DEFAULT 0 NOT NULL,
	"period_allowance" integer DEFAULT 0 NOT NULL,
	"period_id" uuid DEFAULT gen_random_uuid() NOT NULL,
	"period_start" timestamp with time zone NOT NULL,
	"period_end" timestamp with time zone NOT NULL,
	"suspended_at" timestamp with time zone,
	"suspended_reason" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "credit_account_allowance_check" CHECK ("credit_account"."allowance" >= 0),
	CONSTRAINT "credit_account_bonus_check" CHECK ("credit_account"."bonus" >= 0),
	CONSTRAINT "credit_account_suspended_reason_check" CHECK ("credit_account"."suspended_reason" is null or "credit_account"."suspended_reason" in ('abuse', 'payment_dispute', 'other'))
);
--> statement-breakpoint
CREATE TABLE "credit_ledger" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"user_id" text NOT NULL,
	"kind" text NOT NULL,
	"bucket" text NOT NULL,
	"delta" integer NOT NULL,
	"task" text,
	"units" integer,
	"generation_id" uuid,
	"reservation_id" uuid,
	"period_id" uuid NOT NULL,
	"ref" text,
	"balance_after" integer NOT NULL,
	"actor" text DEFAULT 'system' NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "credit_ledger_delta_check" CHECK ("credit_ledger"."delta" <> 0),
	CONSTRAINT "credit_ledger_kind_check" CHECK ("credit_ledger"."kind" in ('grant', 'debit', 'refund', 'expire', 'comp', 'carry')),
	CONSTRAINT "credit_ledger_bucket_check" CHECK ("credit_ledger"."bucket" in ('allowance', 'bonus')),
	CONSTRAINT "credit_ledger_actor_check" CHECK ("credit_ledger"."actor" in ('system', 'billing', 'admin'))
);
--> statement-breakpoint
CREATE TABLE "subscription" (
	"user_id" text PRIMARY KEY NOT NULL,
	"provider" text NOT NULL,
	"customer_id" text,
	"subscription_id" text,
	"plan" text NOT NULL,
	"status" text NOT NULL,
	"trial_ends_at" timestamp with time zone,
	"current_period_start" timestamp with time zone,
	"current_period_end" timestamp with time zone,
	"cancel_at_period_end" boolean DEFAULT false NOT NULL,
	"grace_ends_at" timestamp with time zone,
	"synced_at" timestamp with time zone,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "subscription_customer_id_unique" UNIQUE("customer_id"),
	CONSTRAINT "subscription_subscription_id_unique" UNIQUE("subscription_id"),
	CONSTRAINT "subscription_provider_check" CHECK ("subscription"."provider" in ('stripe', 'fake')),
	CONSTRAINT "subscription_plan_check" CHECK ("subscription"."plan" in ('trial', 'free', 'standard', 'plus')),
	CONSTRAINT "subscription_status_check" CHECK ("subscription"."status" in ('trialing', 'active', 'past_due', 'canceled', 'none'))
);
--> statement-breakpoint
ALTER TABLE "credit_account" ADD CONSTRAINT "credit_account_user_id_user_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."user"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "credit_ledger" ADD CONSTRAINT "credit_ledger_user_id_user_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."user"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "credit_ledger" ADD CONSTRAINT "credit_ledger_generation_id_generation_id_fk" FOREIGN KEY ("generation_id") REFERENCES "public"."generation"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "subscription" ADD CONSTRAINT "subscription_user_id_user_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."user"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "credit_ledger_user_created_idx" ON "credit_ledger" USING btree ("user_id","created_at");--> statement-breakpoint
CREATE INDEX "credit_ledger_reservation_idx" ON "credit_ledger" USING btree ("reservation_id");--> statement-breakpoint
CREATE INDEX "credit_ledger_generation_idx" ON "credit_ledger" USING btree ("generation_id");--> statement-breakpoint
CREATE UNIQUE INDEX "credit_ledger_user_ref_unique" ON "credit_ledger" USING btree ("user_id","ref") WHERE "credit_ledger"."ref" is not null;