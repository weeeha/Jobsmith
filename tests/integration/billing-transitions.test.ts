import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { makeTestDb } from "../helpers/db";
import { assertLedgerMatchesBalance, seedCredits, T0 } from "../helpers/ledger";
import { memoryBilling, signedEvent } from "../helpers/billing";
import { scoped } from "@/lib/db/scoped";
import type { Db } from "@/lib/db/client";
import type { BillingEvent, ProviderSubscription } from "@/lib/billing/driver";
import { applyBillingEvent, endLapsedIfDue } from "@/lib/billing/state";
import { handleWebhook } from "@/lib/billing/webhook";
import { dbMeter } from "@/lib/credits/meter";

const DAY = 86_400_000;
const NOW = new Date("2026-11-20T10:00:00Z");
const CUS = "cus_fake_1";
const SUB = "sub_fake_1";

let ctx: Awaited<ReturnType<typeof makeTestDb>>;
beforeEach(async () => {
  ctx = await makeTestDb();
});
afterEach(async () => {
  await ctx.close();
});

const provider = (patch: Partial<ProviderSubscription> = {}): ProviderSubscription => ({
  id: SUB,
  customerId: CUS,
  plan: "standard",
  status: "active",
  currentPeriodStart: NOW,
  currentPeriodEnd: new Date(NOW.getTime() + 30 * DAY),
  cancelAtPeriodEnd: false,
  ...patch,
});

let n = 0;
const id = () => `evt_${++n}`;
const checkout = (userId: string | null, eventId = id()): BillingEvent => ({ type: "checkout_completed", eventId, createdAt: NOW, userId, customerId: CUS, subscriptionId: SUB });
const changed = (eventId = id()): BillingEvent => ({ type: "subscription_changed", eventId, createdAt: NOW, customerId: CUS, subscriptionId: SUB });
const paid = (invoiceId: string, eventId = id()): BillingEvent => ({ type: "invoice_paid", eventId, createdAt: NOW, customerId: CUS, subscriptionId: SUB, invoiceId });
const failed = (eventId = id()): BillingEvent => ({ type: "invoice_failed", eventId, createdAt: NOW, customerId: CUS, subscriptionId: SUB });
const ended = (eventId = id()): BillingEvent => ({ type: "subscription_ended", eventId, createdAt: NOW, customerId: CUS, subscriptionId: SUB });

// An account seeded through the real writers, with the customer id stored the way checkout does.
async function seed(email: string, opts: { plan?: "trial" | "free" | "standard" | "plus"; allowance?: number; bonus?: number } = {}) {
  const seeded = await seedCredits(ctx.db, email, { ...opts, now: T0 });
  await seeded.s.subscription.update({
    customerId: CUS,
    ...(opts.plan === "standard" || opts.plan === "plus" ? { subscriptionId: SUB, currentPeriodStart: T0 } : {}),
  });
  return seeded;
}

const apply = (event: BillingEvent, p: ProviderSubscription | null, now = NOW) => applyBillingEvent(ctx.db as Db, event, p, now);
const balance = async (s: ReturnType<typeof scoped>) => (await s.creditAccount.get())!;
const ledger = (s: ReturnType<typeof scoped>) => s.creditLedger.listAll();

describe("billing transitions", () => {
  it("1: a checkout moves the trial's unused allowance to bonus and grants nothing", async () => {
    const { userId, s } = await seed("a1@example.com", { allowance: 37 });
    expect(await apply(checkout(userId, "evt_c1"), provider())).toEqual({ outcome: "applied", userId });
    const sub = (await s.subscription.get())!;
    expect(sub).toMatchObject({ plan: "standard", status: "active", customerId: CUS, subscriptionId: SUB, cancelAtPeriodEnd: false, trialEndsAt: null });
    expect(sub.currentPeriodEnd).toEqual(provider().currentPeriodEnd);
    expect(await balance(s)).toMatchObject({ allowance: 0, bonus: 37 });
    const carries = (await ledger(s)).filter((r) => r.kind === "carry");
    expect(carries.map((r) => [r.bucket, r.delta, r.ref])).toEqual([["allowance", -37, null], ["bonus", 37, "change:evt_c1"]]);
    expect((await ledger(s)).filter((r) => r.actor === "billing" && r.kind === "grant")).toHaveLength(0);
    // The same event again changes nothing.
    await apply(checkout(userId, "evt_c1"), provider());
    expect((await ledger(s)).filter((r) => r.kind === "carry")).toHaveLength(2);
    await assertLedgerMatchesBalance(ctx.db);
  });

  it("1: a trial with nothing left writes no carry rows", async () => {
    const { userId, s } = await seed("a1b@example.com", { allowance: 0 });
    await apply(checkout(userId), provider());
    expect((await ledger(s)).filter((r) => r.kind === "carry")).toHaveLength(0);
    expect((await s.subscription.get())!.plan).toBe("standard");
  });

  it("1: a checkout reaches the account through the customer id when it names no user", async () => {
    const { userId } = await seed("a1c@example.com");
    expect(await apply(checkout(null), provider())).toEqual({ outcome: "applied", userId });
  });

  it("2: the first invoice grants the plan's credits once, however often it is replayed", async () => {
    const { userId, s } = await seed("a2@example.com", { allowance: 37 });
    await apply(checkout(userId), provider());
    await apply(paid("in_1"), provider());
    expect(await balance(s)).toMatchObject({ allowance: 600, bonus: 37, periodAllowance: 600 });
    const rows = (await ledger(s)).length;
    await apply(paid("in_1"), provider());
    await apply(paid("in_1", id()), provider());
    expect((await ledger(s)).length).toBe(rows);
    const grant = (await ledger(s)).find((r) => r.ref === "invoice:in_1");
    expect(grant).toMatchObject({ kind: "grant", bucket: "allowance", delta: 600, actor: "billing" });
    await assertLedgerMatchesBalance(ctx.db);
  });

  it("2: an invoice that arrives before its checkout leaves the same balances", async () => {
    const { userId, s } = await seed("a2b@example.com", { allowance: 37 });
    await apply(paid("in_1"), provider());
    await apply(checkout(userId), provider());
    expect(await balance(s)).toMatchObject({ allowance: 600, bonus: 37 });
    await assertLedgerMatchesBalance(ctx.db);
  });

  it("2: a renewal expires the old remainder, grants the plan again and clears past_due", async () => {
    const { s } = await seed("a2c@example.com", { plan: "standard", allowance: 120, bonus: 5 });
    await s.subscription.update({ status: "past_due", graceEndsAt: new Date(NOW.getTime() + 3 * DAY) });
    const next = provider({ currentPeriodStart: new Date(NOW.getTime() + DAY), currentPeriodEnd: new Date(NOW.getTime() + 31 * DAY) });
    await apply(paid("in_2"), next, new Date(NOW.getTime() + DAY));
    expect(await balance(s)).toMatchObject({ allowance: 600, bonus: 5 });
    const tail = (await ledger(s)).slice(-2);
    expect(tail.map((r) => [r.kind, r.delta])).toEqual([["expire", -120], ["grant", 600]]);
    expect(await s.subscription.get()).toMatchObject({ status: "active", graceEndsAt: null });
    await assertLedgerMatchesBalance(ctx.db);
  });

  it("3: an upgrade grants the difference at once, once, and a proration invoice is not a renewal", async () => {
    const { s } = await seed("a3@example.com", { plan: "standard", allowance: 500 });
    await s.creditAccount.update({ periodAllowance: 600 });
    const plus = provider({ plan: "plus", currentPeriodStart: T0 });
    await apply(changed("evt_up"), plus);
    expect(await s.subscription.get()).toMatchObject({ plan: "plus", status: "active" });
    expect(await balance(s)).toMatchObject({ allowance: 1700, periodAllowance: 1800 });
    const grants = (await ledger(s)).filter((r) => r.ref === "change:evt_up");
    expect(grants).toHaveLength(1);
    expect(grants[0]).toMatchObject({ delta: 1200, bucket: "allowance", kind: "grant" });
    await apply(changed("evt_up"), plus);
    expect(await balance(s)).toMatchObject({ allowance: 1700 });
    // The proration invoice of the same period adds nothing.
    await apply(paid("in_prorate"), plus);
    expect(await balance(s)).toMatchObject({ allowance: 1700, periodAllowance: 1800 });
    await assertLedgerMatchesBalance(ctx.db);
  });

  it("4: a downgrade changes the plan only, and the next renewal grants the new plan's allowance", async () => {
    const { s } = await seed("a4@example.com", { plan: "plus", allowance: 900 });
    await apply(changed(), provider({ plan: "standard", currentPeriodStart: T0, cancelAtPeriodEnd: true }));
    expect(await s.subscription.get()).toMatchObject({ plan: "standard", cancelAtPeriodEnd: true });
    expect(await balance(s)).toMatchObject({ allowance: 900 });
    const later = new Date(NOW.getTime() + 31 * DAY);
    await apply(paid("in_3"), provider({ currentPeriodStart: later, currentPeriodEnd: new Date(later.getTime() + 30 * DAY) }), later);
    expect(await balance(s)).toMatchObject({ allowance: 600 });
    await assertLedgerMatchesBalance(ctx.db);
  });

  it("5: a failed payment starts the grace once, keeps the allowance usable and a paid invoice clears it", async () => {
    const { userId, s } = await seed("a5@example.com", { plan: "standard", allowance: 50 });
    await apply(failed(), null);
    const first = (await s.subscription.get())!;
    expect(first.status).toBe("past_due");
    expect(first.graceEndsAt).toEqual(new Date(NOW.getTime() + 7 * DAY));
    await apply(failed(), null, new Date(NOW.getTime() + DAY));
    expect((await s.subscription.get())!.graceEndsAt).toEqual(first.graceEndsAt);
    const reserved = await dbMeter({ globalCap: () => 1_000_000 }).reserve(ctx.db, { userId, task: "score_fit", now: new Date(NOW.getTime() + 2 * DAY) });
    expect(reserved.ok).toBe(true);
    const later = new Date(NOW.getTime() + 3 * DAY);
    await apply(paid("in_4"), provider({ currentPeriodStart: later, currentPeriodEnd: new Date(later.getTime() + 30 * DAY) }), later);
    expect(await s.subscription.get()).toMatchObject({ status: "active", graceEndsAt: null });
    await assertLedgerMatchesBalance(ctx.db);
  });

  it("6: an ended subscription keeps the plan to the period end, then lapses to free and keeps bonus", async () => {
    const { s } = await seed("a6@example.com", { plan: "standard", allowance: 300, bonus: 40 });
    await s.subscription.update({ currentPeriodEnd: new Date(NOW.getTime() + 5 * DAY) });
    await apply(ended(), provider({ status: "canceled", currentPeriodEnd: new Date(NOW.getTime() + 5 * DAY) }));
    expect(await s.subscription.get()).toMatchObject({ plan: "standard", status: "canceled" });
    expect(await endLapsedIfDue(s, NOW)).toBe(false);
    expect(await endLapsedIfDue(s, new Date(NOW.getTime() + 6 * DAY))).toBe(true);
    expect(await s.subscription.get()).toMatchObject({ plan: "free", status: "none" });
    expect(await balance(s)).toMatchObject({ allowance: 0, bonus: 40, periodAllowance: 0 });
    expect((await ledger(s)).some((r) => r.kind === "expire" && r.delta === -300)).toBe(true);
    await assertLedgerMatchesBalance(ctx.db);
  });

  it("6: an out-of-order ended event does not undo a subscription Stripe still reports active", async () => {
    const { s } = await seed("a6b@example.com", { plan: "standard", allowance: 10 });
    await apply(ended(), provider({ status: "active" }));
    expect(await s.subscription.get()).toMatchObject({ plan: "standard", status: "active" });
  });

  it("grace over lapses to free, grace still running does not", async () => {
    const { s } = await seed("a6c@example.com", { plan: "standard", allowance: 10 });
    await s.subscription.update({ status: "past_due", graceEndsAt: new Date(NOW.getTime() + DAY) });
    expect(await endLapsedIfDue(s, NOW)).toBe(false);
    expect(await endLapsedIfDue(s, new Date(NOW.getTime() + 2 * DAY))).toBe(true);
    expect((await s.subscription.get())!.plan).toBe("free");
  });

  it("7 and 8: an unknown plan is ignored, and an unknown customer touches nothing", async () => {
    const { s } = await seed("a7@example.com", { plan: "standard", allowance: 10 });
    const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
    expect((await apply(changed(), null)).outcome).toBe("ignored");
    expect(warn.mock.calls.flat().join(" ")).toBe("[billing] ignored code=unknown_plan type=subscription_changed");
    warn.mockRestore();
    const before = (await ledger(s)).length;
    const stranger: BillingEvent = { ...paid("in_x"), customerId: "cus_nobody" };
    expect(await apply(stranger, provider({ customerId: "cus_nobody" }))).toEqual({ outcome: "unknown_customer", userId: null });
    expect((await ledger(s)).length).toBe(before);
    const strangerCheckout: BillingEvent = { ...checkout(null), customerId: "cus_nobody" };
    expect((await apply(strangerCheckout, provider())).outcome).toBe("unknown_customer");
  });

  it("the meter's lazy roll lapses an expired grace, so a lapsed account is refused no_credits", async () => {
    const { userId, s } = await seed("a9@example.com", { plan: "standard", allowance: 50 });
    await s.subscription.update({ status: "past_due", graceEndsAt: new Date(NOW.getTime() - DAY) });
    const result = await dbMeter({ globalCap: () => 1_000_000 }).reserve(ctx.db, { userId, task: "score_fit", now: NOW });
    expect(!result.ok && result.code).toBe("no_credits");
    expect((await s.subscription.get())!.plan).toBe("free");
    await assertLedgerMatchesBalance(ctx.db);
  });

  it("through the webhook handler, signed fake events take a trial user to Standard and replay changes nothing", async () => {
    const { userId, s } = await seed("a10@example.com", { allowance: 37 });
    const billing = memoryBilling(() => NOW);
    const state = billing.store.read();
    state.subscriptions[SUB] = provider();
    billing.store.write(state);
    const post = (event: BillingEvent) => {
      const { body, headers } = signedEvent(event, NOW);
      return handleWebhook(ctx.db, billing.driver, { rawBody: body, headers }, { now: () => NOW, apply: applyBillingEvent });
    };
    const events = [checkout(userId, "evt_w1"), paid("in_w1", "evt_w2")];
    for (const e of events) expect((await post(e)).status).toBe(200);
    expect(await balance(s)).toMatchObject({ allowance: 600, bonus: 37 });
    const rows = (await ledger(s)).length;
    for (const e of events) expect((await post(e)).status).toBe(200);
    expect((await ledger(s)).length).toBe(rows);
    expect(await balance(s)).toMatchObject({ allowance: 600, bonus: 37 });
    await assertLedgerMatchesBalance(ctx.db);
  });
});
