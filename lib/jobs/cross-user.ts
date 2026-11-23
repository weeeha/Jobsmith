// The only cross-user reads of owned tables the tick makes, and only ids: the
// rows themselves are then handled one account at a time through a Scoped.
// Nothing here selects a text column.
import { and, desc, eq, gte, inArray, isNull, lt, or } from "drizzle-orm";
import type { Db } from "@/lib/db/client";
import * as schema from "@/lib/db/schema";

export async function listStalledRunning(
  db: Db,
  cutoff: Date,
  limit: number,
): Promise<{ id: string; userId: string }[]> {
  return db
    .select({ id: schema.generation.id, userId: schema.generation.userId })
    .from(schema.generation)
    .where(and(eq(schema.generation.status, "running"), lt(schema.generation.startedAt, cutoff)))
    .orderBy(schema.generation.startedAt)
    .limit(limit);
}

// The accounts to compare against their ledger, most recently touched first.
export async function listRecentlyChangedAccounts(
  db: Db,
  limit: number,
): Promise<{ userId: string; allowance: number; bonus: number }[]> {
  return db
    .select({ userId: schema.creditAccount.userId, allowance: schema.creditAccount.allowance, bonus: schema.creditAccount.bonus })
    .from(schema.creditAccount)
    .orderBy(desc(schema.creditAccount.updatedAt))
    .limit(limit);
}

// Billing steps. Ids only, like the rest of this file.
const PAID = ["standard", "plus"] as const;

// Trials whose days are over (strictly after the end, as endTrialIfDue reads it).
export async function listDueTrials(db: Db, now: Date, limit: number): Promise<string[]> {
  const rows = await db
    .select({ userId: schema.subscription.userId })
    .from(schema.subscription)
    .where(and(eq(schema.subscription.plan, "trial"), lt(schema.subscription.trialEndsAt, now)))
    .orderBy(schema.subscription.trialEndsAt)
    .limit(limit);
  return rows.map((r) => r.userId);
}

// Trials that end in the window, for the reminder mail.
export async function listTrialsEndingBetween(db: Db, from: Date, to: Date, limit: number): Promise<{ userId: string; endsAt: Date }[]> {
  const rows = await db
    .select({ userId: schema.subscription.userId, endsAt: schema.subscription.trialEndsAt })
    .from(schema.subscription)
    .where(
      and(
        eq(schema.subscription.plan, "trial"),
        gte(schema.subscription.trialEndsAt, from),
        lt(schema.subscription.trialEndsAt, to),
      ),
    )
    .orderBy(schema.subscription.trialEndsAt)
    .limit(limit);
  return rows.flatMap((r) => (r.endsAt ? [{ userId: r.userId, endsAt: r.endsAt }] : []));
}

// Paid plans whose grace is over, or that were canceled and whose period has ended.
export async function listDueLapses(db: Db, now: Date, limit: number): Promise<string[]> {
  const rows = await db
    .select({ userId: schema.subscription.userId })
    .from(schema.subscription)
    .where(
      and(
        inArray(schema.subscription.plan, [...PAID]),
        or(
          and(
            eq(schema.subscription.status, "past_due"),
            or(isNull(schema.subscription.graceEndsAt), lt(schema.subscription.graceEndsAt, now)),
          ),
          and(
            eq(schema.subscription.status, "canceled"),
            or(isNull(schema.subscription.currentPeriodEnd), lt(schema.subscription.currentPeriodEnd, now)),
          ),
        ),
      ),
    )
    .limit(limit);
  return rows.map((r) => r.userId);
}

export async function addressOf(db: Db, userId: string): Promise<string | null> {
  const [row] = await db.select({ email: schema.user.email }).from(schema.user).where(eq(schema.user.id, userId));
  return row?.email ?? null;
}
