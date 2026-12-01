import { sql } from "drizzle-orm";
import {
  pgTable,
  text,
  uuid,
  integer,
  timestamp,
  index,
  uniqueIndex,
  check,
} from "drizzle-orm/pg-core";
import { user } from "./auth";
import { generation } from "./generation";

export const CREDIT_BUCKETS = ["allowance", "bonus"] as const;
export type CreditBucket = (typeof CREDIT_BUCKETS)[number];
export const LEDGER_KINDS = ["grant", "debit", "refund", "expire", "comp", "carry"] as const;
export type LedgerKind = (typeof LEDGER_KINDS)[number];
export const LEDGER_ACTORS = ["system", "billing", "admin"] as const;
export type LedgerActor = (typeof LEDGER_ACTORS)[number];
export const SUSPENSION_REASONS = ["abuse", "payment_dispute", "other"] as const;
export type SuspensionReason = (typeof SUSPENSION_REASONS)[number];

// One row per account. `allowance` renews with the period; `bonus` never expires.
// Only lib/credits/ledger.ts writes it.
export const creditAccount = pgTable(
  "credit_account",
  {
    userId: text("user_id").primaryKey().references(() => user.id, { onDelete: "cascade" }),
    allowance: integer("allowance").notNull().default(0),
    bonus: integer("bonus").notNull().default(0),
    periodAllowance: integer("period_allowance").notNull().default(0),
    periodId: uuid("period_id").notNull().defaultRandom(),
    periodStart: timestamp("period_start", { withTimezone: true }).notNull(),
    periodEnd: timestamp("period_end", { withTimezone: true }).notNull(),
    suspendedAt: timestamp("suspended_at", { withTimezone: true }),
    suspendedReason: text("suspended_reason", { enum: SUSPENSION_REASONS }),
    createdAt: timestamp("created_at", { withTimezone: true }).defaultNow().notNull(),
    updatedAt: timestamp("updated_at", { withTimezone: true })
      .defaultNow()
      .$onUpdate(() => new Date())
      .notNull(),
  },
  (t) => [
    check("credit_account_allowance_check", sql`${t.allowance} >= 0`),
    check("credit_account_bonus_check", sql`${t.bonus} >= 0`),
    check(
      "credit_account_suspended_reason_check",
      sql`${t.suspendedReason} is null or ${t.suspendedReason} in ('abuse', 'payment_dispute', 'other')`,
    ),
  ],
);

// Append-only: every change to a balance is one row per bucket touched.
export const creditLedger = pgTable(
  "credit_ledger",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    userId: text("user_id").notNull().references(() => user.id, { onDelete: "cascade" }),
    kind: text("kind", { enum: LEDGER_KINDS }).notNull(),
    bucket: text("bucket", { enum: CREDIT_BUCKETS }).notNull(),
    delta: integer("delta").notNull(),
    task: text("task"),
    units: integer("units"),
    generationId: uuid("generation_id").references(() => generation.id, { onDelete: "set null" }),
    reservationId: uuid("reservation_id"),
    periodId: uuid("period_id").notNull(),
    ref: text("ref"),
    balanceAfter: integer("balance_after").notNull(),
    actor: text("actor", { enum: LEDGER_ACTORS }).notNull().default("system"),
    createdAt: timestamp("created_at", { withTimezone: true }).defaultNow().notNull(),
  },
  (t) => [
    index("credit_ledger_user_created_idx").on(t.userId, t.createdAt),
    index("credit_ledger_reservation_idx").on(t.reservationId),
    index("credit_ledger_generation_idx").on(t.generationId),
    uniqueIndex("credit_ledger_user_ref_unique").on(t.userId, t.ref).where(sql`${t.ref} is not null`),
    check("credit_ledger_delta_check", sql`${t.delta} <> 0`),
    check("credit_ledger_kind_check", sql`${t.kind} in ('grant', 'debit', 'refund', 'expire', 'comp', 'carry')`),
    check("credit_ledger_bucket_check", sql`${t.bucket} in ('allowance', 'bonus')`),
    check("credit_ledger_actor_check", sql`${t.actor} in ('system', 'billing', 'admin')`),
  ],
);
