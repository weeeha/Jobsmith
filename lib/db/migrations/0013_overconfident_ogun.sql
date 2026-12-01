CREATE TABLE "admin_action" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"admin_user_id" text,
	"target_user_id" text NOT NULL,
	"action" text NOT NULL,
	"amount" integer,
	"reason" text NOT NULL,
	"note" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "admin_action_action_check" CHECK ("admin_action"."action" in ('comp', 'suspend', 'unsuspend')),
	CONSTRAINT "admin_action_reason_check" CHECK ("admin_action"."reason" in ('support', 'beta', 'refund', 'abuse', 'payment_dispute', 'other')),
	CONSTRAINT "admin_action_note_check" CHECK ("admin_action"."note" is null or char_length("admin_action"."note") <= 200)
);
--> statement-breakpoint
ALTER TABLE "admin_action" ADD CONSTRAINT "admin_action_admin_user_id_user_id_fk" FOREIGN KEY ("admin_user_id") REFERENCES "public"."user"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "admin_action" ADD CONSTRAINT "admin_action_target_user_id_user_id_fk" FOREIGN KEY ("target_user_id") REFERENCES "public"."user"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "admin_action_target_idx" ON "admin_action" USING btree ("target_user_id","created_at");