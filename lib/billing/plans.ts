import type { SubscriptionRow } from "@/lib/db/scoped/subscription";

// Plan names, prices, monthly credits, daily caps and storage. Every number in
// this file is the owner's proposal and a placeholder until confirmed; nothing
// else in the code repeats one, so changing a plan touches only this file.
export const MB = 1024 * 1024;
export const GB = 1024 * MB;

export const PLAN_NAMES = ["trial", "free", "standard", "plus"] as const;
export type PlanName = (typeof PLAN_NAMES)[number];

export type PlanSpec = {
  /** Price in US dollars a month. */
  price: number;
  /** Credits in the monthly allowance. */
  credits: number;
  /** Credits one account may spend in a UTC day; 0 means no daily limit (D15). */
  dailyCap: number;
  storageBytes: number;
};

export const PLANS: Record<PlanName, PlanSpec> = {
  trial: { price: 0, credits: 100, dailyCap: 40, storageBytes: 250 * MB },
  free: { price: 0, credits: 0, dailyCap: 0, storageBytes: 100 * MB },
  standard: { price: 19, credits: 600, dailyCap: 150, storageBytes: 2 * GB },
  plus: { price: 39, credits: 1800, dailyCap: 400, storageBytes: 5 * GB },
};

export const TRIAL_DAYS = 14;
export const FREE_PERIOD_DAYS = 30;

export const PLAN_LABELS: Record<PlanName, string> = {
  trial: "Trial",
  free: "Free",
  standard: "Standard",
  plus: "Plus",
};

// What the account may do right now, from its subscription row. A lapsed trial,
// a canceled plan past its period and a past-due plan past its grace all read as
// free; nothing writes the row for that, so a missed tick cannot over-grant.
export function effectivePlan(sub: SubscriptionRow | null, now: Date): PlanName {
  if (!sub) return "free";
  const t = now.getTime();
  switch (sub.plan) {
    case "trial":
      return sub.trialEndsAt && t > sub.trialEndsAt.getTime() ? "free" : "trial";
    case "free":
      return "free";
    case "standard":
    case "plus": {
      if (sub.status === "canceled") {
        return sub.currentPeriodEnd && t <= sub.currentPeriodEnd.getTime() ? sub.plan : "free";
      }
      if (sub.status === "past_due") {
        return sub.graceEndsAt && t <= sub.graceEndsAt.getTime() ? sub.plan : "free";
      }
      if (sub.status === "none") return "free";
      return sub.plan;
    }
  }
}
