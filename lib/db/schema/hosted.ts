import { sql } from "drizzle-orm";
import { pgTable, text, timestamp, integer, jsonb, uuid, check, index, date, unique } from "drizzle-orm/pg-core";
import { user } from "./auth";

export const DELETION_STATUSES = ["pending", "deleting", "verifying", "verified", "failed"] as const;
export type DeletionStatus = (typeof DELETION_STATUSES)[number];

// Global table: no scoped helper. The row outlives the user it describes, so
// user_id is a plain column with no foreign key. lib/account is its only
// reader and writer.
export const deletionJob = pgTable(
  "deletion_job",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    // Cleared once the deletion is verified, so a verified row holds no id.
    userId: text("user_id"),
    // First 16 hex of sha256(user id): the storage prefix, kept after the id is gone.
    userHash: text("user_hash").notNull(),
    customerId: text("customer_id"),
    status: text("status").notNull().default("pending"),
    attempts: integer("attempts").notNull().default(0),
    found: jsonb("found").notNull().default({}),
    errorCode: text("error_code"),
    requestedAt: timestamp("requested_at", { withTimezone: true }).defaultNow().notNull(),
    lastAttemptAt: timestamp("last_attempt_at", { withTimezone: true }),
    verifiedAt: timestamp("verified_at", { withTimezone: true }),
  },
  (t) => [
    check(
      "deletion_job_status_check",
      sql`${t.status} in ('pending', 'deleting', 'verifying', 'verified', 'failed')`,
    ),
    index("deletion_job_status_idx").on(t.status),
  ],
);

// Global table: one row per UTC day, the sum of credits taken from the global
// daily guard. No user_id and no scoped helper; lib/credits/global-day.ts reads
// and writes it.
export const usageDay = pgTable("usage_day", {
  day: date("day", { mode: "string" }).primaryKey(),
  credits: integer("credits").notNull().default(0),
  alertedAt: timestamp("alerted_at", { withTimezone: true }),
});

export const ADMIN_ACTIONS = ["comp", "suspend", "unsuspend"] as const;
export const ADMIN_REASONS = ["support", "beta", "refund", "abuse", "payment_dispute", "other"] as const;
export type AdminReason = (typeof ADMIN_REASONS)[number];
export const ADMIN_NOTE_MAX = 200;

// Global table: one row per owner action on an account. The admin keeps their
// own history when an account goes (admin_user_id is set null), and an account
// takes its rows with it (target_user_id cascades). lib/admin is its only
// reader and writer. The column is target_user_id, not user_id, on purpose: it
// is the subject of the action, and the deletion verifier's catalog check for
// user_id columns must not see this table as owned data.
export const adminAction = pgTable(
  "admin_action",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    adminUserId: text("admin_user_id").references(() => user.id, { onDelete: "set null" }),
    targetUserId: text("target_user_id")
      .notNull()
      .references(() => user.id, { onDelete: "cascade" }),
    action: text("action", { enum: ADMIN_ACTIONS }).notNull(),
    amount: integer("amount"),
    reason: text("reason", { enum: ADMIN_REASONS }).notNull(),
    note: text("note"),
    createdAt: timestamp("created_at", { withTimezone: true }).defaultNow().notNull(),
  },
  (t) => [
    index("admin_action_target_idx").on(t.targetUserId, t.createdAt),
    check("admin_action_action_check", sql`${t.action} in ('comp', 'suspend', 'unsuspend')`),
    check(
      "admin_action_reason_check",
      sql`${t.reason} in ('support', 'beta', 'refund', 'abuse', 'payment_dispute', 'other')`,
    ),
    check("admin_action_note_check", sql`${t.note} is null or char_length(${t.note}) <= 200`),
  ],
);

export const BILLING_EVENT_OUTCOMES = ["applied", "ignored", "unknown_customer"] as const;
export type BillingEventOutcome = (typeof BILLING_EVENT_OUTCOMES)[number];

// Global table: one row per provider event the webhook has handled, so a replay
// changes nothing. Only the type, ids and outcome are kept, never the payload.
// user_id cascades so an account's rows go with it. lib/billing is its only
// reader and writer.
export const billingEvent = pgTable(
  "billing_event",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    provider: text("provider").notNull(),
    eventId: text("event_id").notNull(),
    type: text("type").notNull(),
    userId: text("user_id").references(() => user.id, { onDelete: "cascade" }),
    providerCreatedAt: timestamp("provider_created_at", { withTimezone: true }).notNull(),
    outcome: text("outcome", { enum: BILLING_EVENT_OUTCOMES }).notNull(),
    processedAt: timestamp("processed_at", { withTimezone: true }).defaultNow().notNull(),
  },
  (t) => [
    unique("billing_event_provider_event_unique").on(t.provider, t.eventId),
    index("billing_event_processed_idx").on(t.processedAt),
    check("billing_event_outcome_check", sql`${t.outcome} in ('applied', 'ignored', 'unknown_customer')`),
  ],
);
