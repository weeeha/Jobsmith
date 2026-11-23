import { SettingsSection } from "@/components/settings/settings-section";
import { CreditsPiece } from "@/components/credits/credits";
import { QuotaPiece } from "@/components/credits/quota";
import { LocalTime } from "@/components/local-time";
import { buttonVariants } from "@/components/ui/button";
import { PLAN_LABELS, type PlanName } from "@/lib/billing/plans";
import { balanceTone, type Balance } from "@/lib/credits/balance";
import type { DailyQuota } from "@/lib/credits/usage";
import { BillingButtons } from "@/components/billing/billing-buttons";
import type { UrlResult } from "@/lib/billing/action-result";
import { cn } from "@/lib/utils";

const MB = 1024 * 1024;

function storageText(bytes: number): string {
  if (bytes >= 1024 * MB) return `${(bytes / (1024 * MB)).toFixed(1)} GB`;
  return `${Math.round(bytes / MB)} MB`;
}

export type PlanSectionProps = {
  plan: PlanName;
  balance: Balance;
  trialEndsAt: Date | null;
  quotas: DailyQuota[];
  storage: { used: number; limit: number };
  // Whether a billing provider is set: Upgrade and Manage billing exist only then.
  billing: boolean;
  // The billing server actions. Without them the section links to the plan page.
  actions?: {
    startCheckout: (plan: "standard" | "plus") => Promise<UrlResult>;
    openPortal: () => Promise<UrlResult>;
  };
};

export function PlanSection({ plan, balance, trialEndsAt, quotas, storage, billing, actions }: PlanSectionProps) {
  const paid = plan === "standard" || plan === "plus";
  return (
    <SettingsSection title="Plan and credits" intro="Your plan, the credits you have left and today's limits.">
      <div className="flex flex-col gap-1">
        <p className="text-sm font-medium text-foreground">{PLAN_LABELS[plan]}</p>
        {plan === "trial" && trialEndsAt ? (
          <p className="text-sm text-muted-foreground">
            Your trial ends on <LocalTime value={trialEndsAt} />.
          </p>
        ) : null}
        {balance.periodEnd && balance.periodAllowance > 0 ? (
          <p className="text-sm text-muted-foreground">
            Credits renew on <LocalTime value={balance.periodEnd} />
          </p>
        ) : null}
      </div>
      <CreditsPiece
        allowance={balance.allowance}
        periodAllowance={balance.periodAllowance}
        bonus={balance.bonus}
        tone={balanceTone(balance)}
      />
      {billing && actions ? (
        <BillingButtons paid={paid} startCheckout={actions.startCheckout} openPortal={actions.openPortal} />
      ) : billing ? (
        <div>
          <a href={paid ? "/settings/plan" : "/pricing"} className={cn(buttonVariants({ variant: "outline" }))}>
            {paid ? "Manage billing" : "Upgrade"}
          </a>
        </div>
      ) : null}
      <div className="flex flex-col gap-3">
        <h3 className="text-sm font-medium text-foreground">Today</h3>
        {quotas.map((q) => (
          <QuotaPiece key={q.task} label={q.label} used={q.used} cap={q.cap} unit={q.unit} />
        ))}
      </div>
      <div className="flex flex-col gap-2">
        <h3 className="text-sm font-medium text-foreground">Storage</h3>
        <QuotaPiece label="Documents and audio" used={Math.round(storage.used / MB)} cap={Math.round(storage.limit / MB)} unit="MB" />
        <p className="text-sm text-muted-foreground">
          {storageText(storage.used)} used of {storageText(storage.limit)}.
        </p>
      </div>
    </SettingsSection>
  );
}
