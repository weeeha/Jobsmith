import { sql } from "drizzle-orm";
import { pgTable, text, timestamp, integer, jsonb, uuid, check, index, date } from "drizzle-orm/pg-core";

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
