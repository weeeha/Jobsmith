import type { Scoped } from "@/lib/db/scoped";
import type { CreditsView } from "@/components/credits/write-paywall";
import { PLANS } from "@/lib/billing/plans";
import { features } from "@/lib/hosted/features";
import { env } from "@/lib/env";
import { getBalance, totalCredits } from "./balance";

/**
 * What the Write dialogs need to show a cost line or a paywall, read once per
 * page. Null when credits are off, so a self-hosted copy renders as before.
 */
export async function creditsView(s: Scoped, now: Date): Promise<CreditsView | null> {
  const on = features();
  if (!on.credits) return null;
  const balance = await getBalance(s, now, { enabled: true });
  if (!balance) return null;
  return {
    remaining: totalCredits(balance),
    plan: balance.plan,
    periodEnd: balance.periodAllowance > 0 && balance.periodEnd ? balance.periodEnd.toISOString() : null,
    billing: on.billing,
    contactEmail: env().HOSTED?.contactEmail ?? null,
    dailyCap: PLANS[balance.plan].dailyCap || null,
  };
}
