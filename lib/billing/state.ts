// The only writer of the subscription row. Credits move through lib/credits/ledger.ts.
import { activeProvider } from "./provider-name";
import { scoped, type Scoped } from "@/lib/db/scoped";
import type { Db } from "@/lib/db/client";
import { grantCredits, rollPeriodIfDue } from "@/lib/credits/ledger";
import { trialPeriod } from "@/lib/credits/period";
import { PLANS, TRIAL_DAYS } from "./plans";

/**
 * Starts the 14-day trial: the subscription, the credit account and one grant
 * row, in one transaction. Returns false and writes nothing when the user
 * already has a subscription.
 */
export async function startTrial(
  db: Db,
  userId: string,
  now: Date,
  options: { provider?: "stripe" | "fake" } = {},
): Promise<boolean> {
  return db.transaction(async (tx) => {
    const s = scoped(tx, userId);
    if (await s.subscription.get()) return false;
    const period = trialPeriod(now);
    await s.subscription.insert({
      provider: options.provider ?? activeProvider(),
      plan: "trial",
      status: "trialing",
      trialEndsAt: new Date(now.getTime() + TRIAL_DAYS * 86_400_000),
    });
    await s.creditAccount.insert({
      allowance: 0,
      bonus: 0,
      periodAllowance: PLANS.trial.credits,
      periodStart: period.start,
      periodEnd: period.end,
    });
    await grantCredits(s, {
      bucket: "allowance",
      amount: PLANS.trial.credits,
      kind: "grant",
      ref: `trial:${userId}`,
      actor: "system",
      now,
    });
    return true;
  });
}

/**
 * A trial whose days are over becomes the Free plan (status none) and its leftover
 * allowance expires, in the caller's transaction. Returns whether it changed. A
 * trial that has not lapsed, and every other plan, is left alone.
 */
export async function endTrialIfDue(s: Scoped, now: Date): Promise<boolean> {
  const sub = await s.subscription.get();
  if (!sub || sub.plan !== "trial") return false;
  if (!(sub.trialEndsAt && now.getTime() > sub.trialEndsAt.getTime())) return false;
  await s.subscription.update({ plan: "free", status: "none", syncedAt: now });
  await rollPeriodIfDue(s, now);
  return true;
}
