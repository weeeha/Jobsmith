import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { makeTestDb, createTestUser } from "../helpers/db";
import { seedCreditsFor } from "../helpers/ledger";
import { memoryBilling, TEST_APP_URL } from "../helpers/billing";
import { scoped } from "@/lib/db/scoped";
import { openPortal, startCheckout } from "@/lib/billing/checkout";
import type { BillingDriver } from "@/lib/billing/driver";
import { fail } from "@/lib/result";

const NOW = new Date("2026-11-22T10:00:00Z");
let ctx: Awaited<ReturnType<typeof makeTestDb>>;
beforeEach(async () => {
  ctx = await makeTestDb();
});
afterEach(async () => {
  await ctx.close();
});

const deps = (driver: BillingDriver) => ({ driver, now: () => NOW, appUrl: TEST_APP_URL });

describe("startCheckout", () => {
  it("gives a trial user a url and stores the customer id on the subscription row at once", async () => {
    const user = await createTestUser(ctx.db, "riley@northwind.example");
    await seedCreditsFor(ctx.db, user.id, { plan: "trial", allowance: 100, now: NOW });
    const { driver, store } = memoryBilling(() => NOW);
    const result = await startCheckout(ctx.db, { userId: user.id, email: user.email, plan: "standard" }, deps(driver));
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(result.data.url).toContain("/dev/billing/checkout?session=cs_fake_");
    const sub = await scoped(ctx.db, user.id).subscription.get();
    const [customerId] = Object.keys(store.read().customers);
    expect(sub?.customerId).toBe(customerId);
  });

  it("builds the return links from the app address and reuses the stored customer", async () => {
    const user = await createTestUser(ctx.db, "riley2@northwind.example");
    await seedCreditsFor(ctx.db, user.id, { plan: "free", now: NOW });
    const { driver, store } = memoryBilling(() => NOW);
    await startCheckout(ctx.db, { userId: user.id, email: user.email, plan: "plus" }, deps(driver));
    await startCheckout(ctx.db, { userId: user.id, email: user.email, plan: "standard" }, deps(driver));
    const state = store.read();
    expect(Object.keys(state.customers)).toHaveLength(1);
    for (const session of Object.values(state.sessions)) {
      expect(session.successUrl).toBe(`${TEST_APP_URL}/settings/plan?checkout=done`);
      expect(session.cancelUrl).toBe(`${TEST_APP_URL}/pricing`);
    }
  });

  it("creates a free subscription for an account that has none", async () => {
    const user = await createTestUser(ctx.db, "riley3@northwind.example");
    const { driver } = memoryBilling(() => NOW);
    expect((await startCheckout(ctx.db, { userId: user.id, email: user.email, plan: "standard" }, deps(driver))).ok).toBe(true);
    expect(await scoped(ctx.db, user.id).subscription.get()).toMatchObject({ plan: "free" });
  });

  it("refuses a user on an active paid plan", async () => {
    const user = await createTestUser(ctx.db, "riley4@northwind.example");
    await seedCreditsFor(ctx.db, user.id, { plan: "standard", allowance: 600, now: NOW });
    const { driver } = memoryBilling(() => NOW);
    const result = await startCheckout(ctx.db, { userId: user.id, email: user.email, plan: "plus" }, deps(driver));
    expect(!result.ok && result.code).toBe("already_subscribed");
  });

  it("answers billing_unavailable when the driver fails, and stores nothing", async () => {
    const user = await createTestUser(ctx.db, "riley5@northwind.example");
    await seedCreditsFor(ctx.db, user.id, { plan: "trial", now: NOW });
    const { driver } = memoryBilling(() => NOW);
    const broken: BillingDriver = { ...driver, createCheckout: async () => fail("billing_error", "down") };
    const result = await startCheckout(ctx.db, { userId: user.id, email: user.email, plan: "standard" }, deps(broken));
    expect(!result.ok && result.code).toBe("billing_unavailable");
    expect((await scoped(ctx.db, user.id).subscription.get())?.customerId).toBeNull();
  });
});

describe("openPortal", () => {
  it("needs a customer, then returns the portal url", async () => {
    const user = await createTestUser(ctx.db, "riley6@northwind.example");
    await seedCreditsFor(ctx.db, user.id, { plan: "trial", now: NOW });
    const { driver } = memoryBilling(() => NOW);
    const none = await openPortal(ctx.db, { userId: user.id }, deps(driver));
    expect(!none.ok && none.code).toBe("no_customer");
    await startCheckout(ctx.db, { userId: user.id, email: user.email, plan: "standard" }, deps(driver));
    const portal = await openPortal(ctx.db, { userId: user.id }, deps(driver));
    expect(portal.ok && portal.data.url).toContain("/dev/billing/checkout?portal=cus_fake_");
  });
});
