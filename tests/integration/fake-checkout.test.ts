import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { makeTestDb, createTestUser } from "../helpers/db";
import { assertLedgerMatchesBalance, seedCreditsFor } from "../helpers/ledger";
import { memoryBilling, TEST_APP_URL, TEST_WEBHOOK_SECRET } from "../helpers/billing";
import { scoped } from "@/lib/db/scoped";
import { startCheckout } from "@/lib/billing/checkout";
import { failFakePayment, payFakeCheckout, type FakeCheckoutDeps } from "@/lib/billing/fake-checkout";
import { handleWebhook } from "@/lib/billing/webhook";
import { applyBillingEvent } from "@/lib/billing/state";

const NOW = new Date("2026-11-22T10:00:00Z");
let ctx: Awaited<ReturnType<typeof makeTestDb>>;
beforeEach(async () => {
  ctx = await makeTestDb();
});
afterEach(async () => {
  await ctx.close();
});

async function setup(plan: "trial" | "standard" = "trial", allowance = 100) {
  const user = await createTestUser(ctx.db, `riley-${plan}@northwind.example`);
  await seedCreditsFor(ctx.db, user.id, { plan, allowance, now: NOW });
  const billing = memoryBilling(() => NOW);
  const fake: FakeCheckoutDeps = {
    store: billing.store,
    webhookSecret: TEST_WEBHOOK_SECRET,
    now: () => NOW,
    // The same handler the route calls, with the real transitions.
    post: async (body, headers) =>
      (await handleWebhook(ctx.db, billing.driver, { rawBody: body, headers }, { now: () => NOW, apply: applyBillingEvent })).status,
  };
  const started = await startCheckout(ctx.db, { userId: user.id, email: user.email, plan: "standard" }, { driver: billing.driver, now: () => NOW, appUrl: TEST_APP_URL }).catch(() => null);
  const sessionId = Object.keys(billing.store.read().sessions)[0] ?? "";
  return { user, fake, started, sessionId, billing };
}

describe("fake checkout", () => {
  it("Pay turns a trial into Standard with 600 credits through the webhook", async () => {
    const { user, fake, sessionId } = await setup();
    const result = await payFakeCheckout(fake, sessionId, user.id);
    expect(result).toEqual({ ok: true, data: { redirect: `${TEST_APP_URL}/settings/plan?checkout=done` } });
    const s = scoped(ctx.db, user.id);
    expect(await s.subscription.get()).toMatchObject({ plan: "standard", status: "active" });
    expect(await s.creditAccount.get()).toMatchObject({ allowance: 600, bonus: 100 });
    await assertLedgerMatchesBalance(ctx.db);
  });

  it("Fail payment makes a paid account past_due", async () => {
    const { user, fake, sessionId } = await setup();
    await payFakeCheckout(fake, sessionId, user.id);
    const result = await failFakePayment(fake, sessionId, user.id);
    expect(result.ok).toBe(true);
    expect(await scoped(ctx.db, user.id).subscription.get()).toMatchObject({ plan: "standard", status: "past_due" });
  });

  it("refuses a session that belongs to someone else", async () => {
    const { fake, sessionId } = await setup();
    const result = await payFakeCheckout(fake, sessionId, "someone-else");
    expect(!result.ok && result.code).toBe("not_found");
  });
});
