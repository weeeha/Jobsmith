import { describe, expect, it } from "vitest";
import { GB, MB, PLANS, effectivePlan, TRIAL_DAYS } from "@/lib/billing/plans";
import type { SubscriptionRow } from "@/lib/db/scoped/subscription";

describe("PLANS", () => {
  it("holds the proposed table", () => {
    expect(PLANS).toEqual({
      trial: { price: 0, credits: 100, dailyCap: 40, storageBytes: 250 * MB },
      free: { price: 0, credits: 0, dailyCap: 0, storageBytes: 100 * MB },
      standard: { price: 19, credits: 600, dailyCap: 150, storageBytes: 2 * GB },
      plus: { price: 39, credits: 1800, dailyCap: 400, storageBytes: 5 * GB },
    });
    expect(TRIAL_DAYS).toBe(14);
  });
});

function sub(over: Partial<SubscriptionRow>): SubscriptionRow {
  return {
    userId: "u",
    provider: "fake",
    customerId: null,
    subscriptionId: null,
    plan: "standard",
    status: "active",
    trialEndsAt: null,
    currentPeriodStart: null,
    currentPeriodEnd: null,
    cancelAtPeriodEnd: false,
    graceEndsAt: null,
    syncedAt: null,
    createdAt: new Date(0),
    updatedAt: new Date(0),
    ...over,
  };
}

describe("effectivePlan", () => {
  const end = new Date("2026-11-15T10:00:00Z");
  const before = new Date(end.getTime() - 1);
  const after = new Date(end.getTime() + 1);

  it("reads no row as free", () => {
    expect(effectivePlan(null, end)).toBe("free");
  });

  it("keeps a trial until its end and then reads free", () => {
    const trial = sub({ plan: "trial", status: "trialing", trialEndsAt: end });
    expect(effectivePlan(trial, before)).toBe("trial");
    expect(effectivePlan(trial, end)).toBe("trial");
    expect(effectivePlan(trial, after)).toBe("free");
  });

  it("keeps a canceled plan to the period end, then free", () => {
    const canceled = sub({ status: "canceled", currentPeriodEnd: end });
    expect(effectivePlan(canceled, before)).toBe("standard");
    expect(effectivePlan(canceled, after)).toBe("free");
  });

  it("keeps a past-due plan through its grace, then free", () => {
    const due = sub({ status: "past_due", graceEndsAt: end });
    expect(effectivePlan(due, before)).toBe("standard");
    expect(effectivePlan(due, after)).toBe("free");
  });

  it("returns the paid plan while active and free for a free row", () => {
    expect(effectivePlan(sub({ plan: "plus" }), after)).toBe("plus");
    expect(effectivePlan(sub({ plan: "free", status: "none" }), after)).toBe("free");
  });
});
