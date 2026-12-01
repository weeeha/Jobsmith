import { LocalTime } from "@/components/local-time";
import { PaywallPiece } from "@/components/credits/paywall";
import { buttonVariants } from "@/components/ui/button";
import type { PlanName } from "@/lib/billing/plans";
import { cn } from "@/lib/utils";

export type CreditsView = {
  remaining: number;
  plan: PlanName;
  // ISO time the credits renew; null when they do not (a Free plan with no allowance).
  periodEnd: string | null;
  billing: boolean;
  contactEmail: string | null;
  dailyCap: number | null;
};

/**
 * What stands in for the primary button when the account cannot pay: on a trial
 * or Free plan, "Upgrade"; on a paid plan, when the credits renew, with Plus
 * offered on Standard. With billing off there is nothing to upgrade to, so the
 * piece says only that credits are out.
 */
export function WritePaywall({ credits, cost }: { credits: CreditsView; cost: number }) {
  const paid = credits.plan === "standard" || credits.plan === "plus";
  const detail = `This needs ${cost} ${cost === 1 ? "credit" : "credits"} and you have ${credits.remaining}.`;
  return (
    <PaywallPiece
      title="Out of credits"
      detail={detail}
      action={
        <div className="flex flex-wrap items-center gap-3">
          {paid ? (
            <span className="text-sm text-foreground">
              Credits renew on {credits.periodEnd ? <LocalTime value={credits.periodEnd} mode="day" /> : "your next billing date"}
            </span>
          ) : null}
          {credits.billing && !paid ? (
            <a href="/pricing" className={cn(buttonVariants({ size: "sm" }))}>
              Upgrade
            </a>
          ) : null}
          {credits.billing && credits.plan === "standard" ? (
            <a href="/pricing" className={cn(buttonVariants({ variant: "outline", size: "sm" }))}>
              Get Plus
            </a>
          ) : null}
        </div>
      }
    />
  );
}
