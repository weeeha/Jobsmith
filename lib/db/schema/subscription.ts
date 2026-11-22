import { sql } from "drizzle-orm";
import { pgTable, text, boolean, timestamp, check } from "drizzle-orm/pg-core";
import { user } from "./auth";

export const SUBSCRIPTION_PROVIDERS = ["stripe", "fake"] as const;
export const SUBSCRIPTION_PLANS = ["trial", "free", "standard", "plus"] as const;
export type SubscriptionPlan = (typeof SUBSCRIPTION_PLANS)[number];
export const SUBSCRIPTION_STATUSES = ["trialing", "active", "past_due", "canceled", "none"] as const;
export type SubscriptionStatus = (typeof SUBSCRIPTION_STATUSES)[number];

// One row per account. lib/billing/state.ts is its only writer.
export const subscription = pgTable(
  "subscription",
  {
    userId: text("user_id").primaryKey().references(() => user.id, { onDelete: "cascade" }),
    provider: text("provider", { enum: SUBSCRIPTION_PROVIDERS }).notNull(),
    customerId: text("customer_id").unique(),
    subscriptionId: text("subscription_id").unique(),
    plan: text("plan", { enum: SUBSCRIPTION_PLANS }).notNull(),
    status: text("status", { enum: SUBSCRIPTION_STATUSES }).notNull(),
    trialEndsAt: timestamp("trial_ends_at", { withTimezone: true }),
    currentPeriodStart: timestamp("current_period_start", { withTimezone: true }),
    currentPeriodEnd: timestamp("current_period_end", { withTimezone: true }),
    cancelAtPeriodEnd: boolean("cancel_at_period_end").notNull().default(false),
    graceEndsAt: timestamp("grace_ends_at", { withTimezone: true }),
    syncedAt: timestamp("synced_at", { withTimezone: true }),
    createdAt: timestamp("created_at", { withTimezone: true }).defaultNow().notNull(),
    updatedAt: timestamp("updated_at", { withTimezone: true })
      .defaultNow()
      .$onUpdate(() => new Date())
      .notNull(),
  },
  (t) => [
    check("subscription_provider_check", sql`${t.provider} in ('stripe', 'fake')`),
    check("subscription_plan_check", sql`${t.plan} in ('trial', 'free', 'standard', 'plus')`),
    check(
      "subscription_status_check",
      sql`${t.status} in ('trialing', 'active', 'past_due', 'canceled', 'none')`,
    ),
  ],
);
