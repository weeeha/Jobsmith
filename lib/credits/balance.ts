import type { Scoped } from "@/lib/db/scoped";
import { effectivePlan, type PlanName } from "@/lib/billing/plans";
import { features } from "@/lib/hosted/features";

export type Balance = {
  allowance: number;
  bonus: number;
  periodAllowance: number;
  periodEnd: Date | null;
  plan: PlanName;
  suspended: boolean;
};

export const LOW_BALANCE_FRACTION = 0.2;

function creditsOn(): boolean {
  try {
    return features().credits;
  } catch {
    return false;
  }
}

/**
 * The account's credits as the screens show them, or null when credits are off.
 * An account the trial hook missed reads as an empty Free account (it gets its
 * rows at its first reservation).
 */
export async function getBalance(s: Scoped, now: Date, options: { enabled?: boolean } = {}): Promise<Balance | null> {
  if (!(options.enabled ?? creditsOn())) return null;
  const [account, sub] = await Promise.all([s.creditAccount.get(), s.subscription.get()]);
  return {
    allowance: account?.allowance ?? 0,
    bonus: account?.bonus ?? 0,
    periodAllowance: account?.periodAllowance ?? 0,
    periodEnd: account?.periodEnd ?? null,
    plan: effectivePlan(sub, now),
    suspended: Boolean(account?.suspendedAt),
  };
}

/** Warning below 20 percent of the period's allowance, and when nothing is left at all. */
export function balanceTone(b: Balance): "normal" | "warning" {
  if (b.allowance + b.bonus <= 0) return "warning";
  return b.allowance < b.periodAllowance * LOW_BALANCE_FRACTION ? "warning" : "normal";
}

/** Everything the account can spend now: the allowance and the bonus. */
export function totalCredits(b: Pick<Balance, "allowance" | "bonus">): number {
  return b.allowance + b.bonus;
}
