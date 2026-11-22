// The only writer of the subscription row. Credits move through lib/credits/ledger.ts.
import { env } from "@/lib/env";
import { scoped } from "@/lib/db/scoped";
import type { Db } from "@/lib/db/client";
import { grantCredits } from "@/lib/credits/ledger";
import { trialPeriod } from "@/lib/credits/period";
import { PLANS, TRIAL_DAYS } from "./plans";

function activeProvider(): "stripe" | "fake" {
  // A trial row has no payment provider yet, but the column is not null: it holds
  // the provider billing runs on, and "fake" when billing is off.
  try {
    return env().BILLING === "stripe" ? "stripe" : "fake";
  } catch {
    return "fake";
  }
}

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
