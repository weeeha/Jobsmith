// The only writer of the subscription row. Credits move through lib/credits/ledger.ts.
import { activeProvider } from "./provider-name";
import { scoped, type Scoped } from "@/lib/db/scoped";
import type { Db } from "@/lib/db/client";
import { eq } from "drizzle-orm";
import * as schema from "@/lib/db/schema";
import {
  carryToBonus,
  ensureFreeAccount,
  expireAllowance,
  grantCredits,
  grantUpgradeDifference,
  hasBillingGrantInPeriod,
  renewAllowance,
  rollPeriodIfDue,
  setPeriod,
} from "@/lib/credits/ledger";
import { freePeriod, trialPeriod } from "@/lib/credits/period";
import type { BillingEvent, ProviderSubscription } from "./driver";
import { GRACE_DAYS } from "./driver";
import { PLANS, TRIAL_DAYS, type PlanName } from "./plans";
import type { SubscriptionRow } from "@/lib/db/scoped/subscription";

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

const DAY_MS = 86_400_000;
const RANK: Record<PlanName, number> = { trial: 0, free: 0, standard: 1, plus: 2 };
const isPaid = (plan: PlanName): plan is "standard" | "plus" => plan === "standard" || plan === "plus";

/**
 * A paid plan whose grace is over (past_due) or whose canceled period has ended
 * becomes Free: status none, the allowance expires, bonus credits and data stay,
 * and a free period starts. Runs on the caller's transaction with the account's
 * row lock held. Returns whether it changed.
 */
export async function endLapsedIfDue(s: Scoped, now: Date): Promise<boolean> {
  const sub = await s.subscription.get();
  if (!sub || !isPaid(sub.plan as PlanName)) return false;
  const t = now.getTime();
  const graceOver = sub.status === "past_due" && (!sub.graceEndsAt || t > sub.graceEndsAt.getTime());
  const canceledOver = sub.status === "canceled" && (!sub.currentPeriodEnd || t > sub.currentPeriodEnd.getTime());
  if (!graceOver && !canceledOver) return false;
  await s.subscription.update({
    plan: "free",
    status: "none",
    subscriptionId: null,
    cancelAtPeriodEnd: false,
    graceEndsAt: null,
    currentPeriodStart: null,
    currentPeriodEnd: null,
    syncedAt: now,
  });
  const account = await s.creditAccount.get();
  if (account) {
    await expireAllowance(s, { ref: `expire:${account.periodId}`, now });
    const period = freePeriod(now);
    await setPeriod(s, { start: period.start, end: period.end, allowance: 0 });
  }
  return true;
}

type ApplyResult = { outcome: "applied" | "ignored" | "unknown_customer"; userId: string | null };

async function userOf(tx: Db, event: BillingEvent): Promise<string | null> {
  if (event.type === "checkout_completed" && event.userId) {
    const [found] = await tx.select({ id: schema.user.id }).from(schema.user).where(eq(schema.user.id, event.userId));
    if (found) return found.id;
  }
  const [row] = await tx
    .select({ userId: schema.subscription.userId })
    .from(schema.subscription)
    .where(eq(schema.subscription.customerId, event.customerId));
  return row?.userId ?? null;
}

function mirrorFields(provider: ProviderSubscription, event: BillingEvent, now: Date, current: SubscriptionRow) {
  const grace =
    provider.status === "past_due"
      ? (current.graceEndsAt ?? new Date(now.getTime() + GRACE_DAYS * DAY_MS))
      : null;
  return {
    plan: provider.plan,
    status: provider.status,
    customerId: event.customerId,
    subscriptionId: provider.id,
    trialEndsAt: null,
    currentPeriodStart: provider.currentPeriodStart,
    currentPeriodEnd: provider.currentPeriodEnd,
    cancelAtPeriodEnd: provider.cancelAtPeriodEnd,
    graceEndsAt: grace,
    syncedAt: now,
  } as const;
}

/**
 * The state machine behind the webhook (spec 5.8). It mirrors the provider's
 * current subscription, not the order events arrive in, and every credit it
 * grants carries a unique ref, so a replay changes nothing. The account's row is
 * locked first, so a webhook and a reservation cannot interleave. Nothing from
 * the provider's payload is stored.
 */
export async function applyBillingEvent(
  tx: Db,
  event: BillingEvent,
  provider: ProviderSubscription | null,
  now: Date,
): Promise<ApplyResult> {
  const userId = await userOf(tx, event);
  if (!userId) return { outcome: "unknown_customer", userId: null };
  const s = scoped(tx, userId);
  if (!(await s.creditAccount.lockForUpdate())) {
    await ensureFreeAccount(s, now);
    await s.creditAccount.lockForUpdate();
  }
  const sub = await s.subscription.get();
  if (!sub) return { outcome: "unknown_customer", userId: null };
  const stored = sub.plan as PlanName;

  const ignored = (code: string): ApplyResult => {
    console.warn(`[billing] ignored code=${code} type=${event.type}`);
    return { outcome: "ignored", userId };
  };

  // A trial or free account taking a paid plan: mirror the provider and move the
  // unused allowance into bonus. The invoice grants the plan's credits.
  const adopt = async (p: ProviderSubscription) => {
    await s.subscription.update(mirrorFields(p, event, now, sub));
    await carryToBonus(s, { ref: `change:${event.eventId}`, now });
  };

  switch (event.type) {
    case "checkout_completed": {
      if (!provider) return ignored("unknown_plan");
      if (isPaid(stored)) {
        await s.subscription.update(mirrorFields(provider, event, now, sub));
      } else {
        await adopt(provider);
      }
      return { outcome: "applied", userId };
    }
    case "invoice_paid": {
      let plan: PlanName = stored;
      if (provider) {
        if (!isPaid(stored)) await adopt(provider);
        else await s.subscription.update(mirrorFields(provider, event, now, sub));
        plan = provider.plan;
      }
      if (!isPaid(plan)) return ignored("unknown_plan");
      const latest = provider ?? { currentPeriodStart: sub.currentPeriodStart, currentPeriodEnd: sub.currentPeriodEnd };
      const start = latest.currentPeriodStart ?? now;
      const end = latest.currentPeriodEnd ?? new Date(now.getTime() + 30 * DAY_MS);
      // An invoice inside a period that already holds its plan credits (a
      // proration after an upgrade) is not a renewal.
      const newPeriod = !sub.currentPeriodStart || start.getTime() > sub.currentPeriodStart.getTime();
      const alreadyGranted = await hasBillingGrantInPeriod(s);
      if (newPeriod || !alreadyGranted) {
        await renewAllowance(s, { ref: `invoice:${event.invoiceId}`, credits: PLANS[plan].credits, start, end, now });
      }
      await s.subscription.update({ status: "active", graceEndsAt: null, syncedAt: now });
      return { outcome: "applied", userId };
    }
    case "subscription_changed": {
      if (!provider) return ignored("unknown_plan");
      if (!isPaid(stored)) {
        await adopt(provider);
        return { outcome: "applied", userId };
      }
      const upgrade = RANK[provider.plan] > RANK[stored] && provider.status === "active";
      await s.subscription.update(mirrorFields(provider, event, now, sub));
      if (upgrade) {
        await grantUpgradeDifference(s, {
          ref: `change:${event.eventId}`,
          amount: PLANS[provider.plan].credits - PLANS[stored].credits,
          now,
        });
      }
      return { outcome: "applied", userId };
    }
    case "invoice_failed": {
      if (!isPaid(stored)) return ignored("no_paid_plan");
      await s.subscription.update({
        status: "past_due",
        graceEndsAt: sub.graceEndsAt ?? new Date(now.getTime() + GRACE_DAYS * DAY_MS),
        syncedAt: now,
      });
      return { outcome: "applied", userId };
    }
    case "subscription_ended": {
      if (!isPaid(stored)) return ignored("no_paid_plan");
      if (provider && provider.status !== "canceled") {
        // Stripe still says the subscription lives: the later state wins.
        await s.subscription.update(mirrorFields(provider, event, now, sub));
        return { outcome: "applied", userId };
      }
      await s.subscription.update({
        status: "canceled",
        cancelAtPeriodEnd: false,
        graceEndsAt: null,
        ...(provider ? { currentPeriodStart: provider.currentPeriodStart, currentPeriodEnd: provider.currentPeriodEnd } : {}),
        syncedAt: now,
      });
      await endLapsedIfDue(s, now);
      return { outcome: "applied", userId };
    }
  }
}

/**
 * Remembers the provider's customer id on the account's subscription row as soon
 * as Checkout is opened, so the webhook can find the account by customer. An
 * account with no subscription row gets a Free one first. Does nothing when the
 * row already holds this customer.
 */
export async function storeCustomerId(db: Db, userId: string, customerId: string, now: Date): Promise<void> {
  await db.transaction(async (tx) => {
    const s = scoped(tx, userId);
    if (!(await s.subscription.get())) await ensureFreeAccount(s, now);
    const sub = await s.subscription.get();
    if (sub && sub.customerId !== customerId) await s.subscription.update({ customerId });
  });
}
