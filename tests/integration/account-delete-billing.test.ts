import { eq } from "drizzle-orm";
import { describe, expect, it, vi } from "vitest";
import { requestDeletion, runDeletion } from "@/lib/account/delete";
import type { BillingDeletionPort, DeletionDeps } from "@/lib/account/ports";
import { retryFailedDeletions } from "@/lib/jobs/steps";
import * as schema from "@/lib/db/schema";
import { fail, ok } from "@/lib/result";
import { makeTestDb } from "../helpers/db";
import { seedAccount } from "../helpers/account";
import { seedCreditsFor } from "../helpers/ledger";
import { memoryBilling } from "../helpers/billing";

const T0 = new Date("2026-12-01T10:00:00Z");
const now = () => new Date("2026-12-01T10:00:00Z");

async function paidAccount(email: string, plan: "standard" | "trial" = "standard") {
  const t = await makeTestDb();
  const account = await seedAccount(t.db, email);
  const { s } = await seedCreditsFor(t.db, account.user.id, { plan, allowance: 50, now: T0 });
  const billing = memoryBilling(now);
  if (plan === "standard") {
    const state = billing.store.read();
    state.customers["cus_fake_1"] = { email, userId: account.user.id, deleted: false };
    state.subscriptions["sub_fake_1"] = {
      id: "sub_fake_1",
      customerId: "cus_fake_1",
      plan: "standard",
      status: "active",
      currentPeriodStart: T0,
      currentPeriodEnd: new Date(T0.getTime() + 30 * 86_400_000),
      cancelAtPeriodEnd: false,
    };
    billing.store.write(state);
    await s.subscription.update({ customerId: "cus_fake_1", subscriptionId: "sub_fake_1" });
  }
  return { ...t, ...account, billing, s };
}

const depsOf = (storage: DeletionDeps["storage"], billing: BillingDeletionPort | null): DeletionDeps => ({ storage, billing, email: null, now, hosted: true });

describe("deleting a paid account", () => {
  it("cancels the subscription, deletes the customer, removes every row and object and ends verified", async () => {
    const t = await paidAccount("paid@example.com");
    try {
      const deps = depsOf(t.storage, t.billing.driver);
      const requested = await requestDeletion(t.db, t.user.id, deps);
      expect(requested.ok).toBe(true);
      const [pending] = await t.db.select().from(schema.deletionJob);
      expect(pending.customerId).toBe("cus_fake_1");
      if (!requested.ok) return;
      await runDeletion(t.db, requested.data.jobId, deps);
      const state = t.billing.store.read();
      expect(state.subscriptions["sub_fake_1"].status).toBe("canceled");
      expect(state.customers["cus_fake_1"].deleted).toBe(true);
      const [job] = await t.db.select().from(schema.deletionJob);
      expect(job).toMatchObject({ status: "verified", userId: null, customerId: null });
      expect(await t.db.select().from(schema.user).where(eq(schema.user.id, t.user.id))).toHaveLength(0);
      expect(t.objects.size).toBe(0);
    } finally {
      await t.close();
    }
  });

  it("ends failed with a code when the cancel fails, keeps the user row, and a retry with a healthy driver verifies", async () => {
    const t = await paidAccount("paid2@example.com");
    try {
      const broken: BillingDeletionPort = { ...t.billing.driver, cancelNow: async () => fail("billing_error", "down") };
      const bad = depsOf(t.storage, broken);
      const requested = await requestDeletion(t.db, t.user.id, bad);
      if (!requested.ok) throw new Error("request failed");
      await runDeletion(t.db, requested.data.jobId, bad);
      const [failed] = await t.db.select().from(schema.deletionJob);
      expect(failed).toMatchObject({ status: "failed", errorCode: "billing_error" });
      expect(await t.db.select().from(schema.user).where(eq(schema.user.id, t.user.id))).toHaveLength(1);
      expect(t.objects.size).toBe(2);
      // An hour later the tick tries again with a working driver.
      const later = new Date(now().getTime() + 2 * 3_600_000);
      const good = { ...depsOf(t.storage, t.billing.driver), now: () => later };
      expect(await retryFailedDeletions(t.db, { deletion: good }, later)).toBeGreaterThan(0);
      const [done] = await t.db.select().from(schema.deletionJob);
      expect(done.status).toBe("verified");
      expect(t.billing.store.read().subscriptions["sub_fake_1"].status).toBe("canceled");
    } finally {
      await t.close();
    }
  });

  it("fails the job with found.customer true when the customer is still there after the steps", async () => {
    const t = await paidAccount("paid3@example.com");
    try {
      const stubborn: BillingDeletionPort = { ...t.billing.driver, deleteCustomer: async () => ok(null) };
      const deps = depsOf(t.storage, stubborn);
      const requested = await requestDeletion(t.db, t.user.id, deps);
      if (!requested.ok) throw new Error("request failed");
      await runDeletion(t.db, requested.data.jobId, deps);
      const [job] = await t.db.select().from(schema.deletionJob);
      expect(job.status).toBe("failed");
      expect((job.found as { customer: boolean }).customer).toBe(true);
    } finally {
      await t.close();
    }
  });

  it("makes no billing call for a trial account with no customer", async () => {
    const t = await paidAccount("trial@example.com", "trial");
    try {
      const spy = {
        cancelNow: vi.fn(async () => ok(null)),
        deleteCustomer: vi.fn(async () => ok(null)),
        customerExists: vi.fn(async () => ok(false)),
      };
      const deps = depsOf(t.storage, spy);
      const requested = await requestDeletion(t.db, t.user.id, deps);
      if (!requested.ok) throw new Error("request failed");
      await runDeletion(t.db, requested.data.jobId, deps);
      expect(spy.cancelNow).not.toHaveBeenCalled();
      expect(spy.deleteCustomer).not.toHaveBeenCalled();
      expect(spy.customerExists).not.toHaveBeenCalled();
      expect((await t.db.select().from(schema.deletionJob))[0].status).toBe("verified");
    } finally {
      await t.close();
    }
  });

  it("with billing off deletes as before", async () => {
    const t = await paidAccount("off@example.com");
    try {
      const deps = depsOf(t.storage, null);
      const requested = await requestDeletion(t.db, t.user.id, deps);
      if (!requested.ok) throw new Error("request failed");
      await runDeletion(t.db, requested.data.jobId, deps);
      expect((await t.db.select().from(schema.deletionJob))[0].status).toBe("verified");
    } finally {
      await t.close();
    }
  });
});
