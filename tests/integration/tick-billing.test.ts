import { describe, expect, it, vi } from "vitest";
import { makeTestDb } from "../helpers/db";
import { assertLedgerMatchesBalance, seedCredits } from "../helpers/ledger";
import { memoryBilling, signedEvent } from "../helpers/billing";
import { endExpiredTrials, endLapsedPlans, purgeBillingEvents, sendTrialEnding, type TickDeps } from "@/lib/jobs/steps";
import { runTick, STEPS } from "@/lib/jobs/tick";
import { paymentFailedAfterCommit, sendPaymentFailed } from "@/lib/billing/emails";
import { applyBillingEvent } from "@/lib/billing/state";
import { handleWebhook } from "@/lib/billing/webhook";
import { createMemoryStorage } from "@/lib/storage/memory";
import type { EmailDriver, EmailMessage } from "@/lib/email/driver";
import type { BillingEvent } from "@/lib/billing/driver";
import { ok } from "@/lib/result";
import * as schema from "@/lib/db/schema";

vi.mock("@/lib/env", () => ({ env: () => ({ APP_URL: "https://jobs.northwind.example" }) }));

const DAY = 86_400_000;
const HOUR = 3_600_000;
const NOW = new Date("2026-12-10T10:00:00Z");
const deletion = { storage: createMemoryStorage(), billing: null, email: null, now: () => NOW, hosted: true };

function mailbox() {
  const sent: EmailMessage[] = [];
  const email: EmailDriver = {
    name: "fake",
    async send(message) {
      sent.push(message);
      return ok({ messageId: `m${sent.length}` });
    },
  };
  return { sent, email };
}
const withMail = (email: EmailDriver | null): TickDeps => ({ deletion, credits: { meter: undefined as never, email, adminEmails: [], globalCap: 1 } });
// A trial that ends `ms` from NOW (seeded trials last 14 days).
const trialEndingIn = (ms: number) => new Date(NOW.getTime() + ms - 14 * DAY);

describe("endExpiredTrials", () => {
  it("moves an ended trial to free, expires its allowance and keeps bonus; leaves one ending tomorrow", async () => {
    const { db, close } = await makeTestDb();
    try {
      const gone = await seedCredits(db, "e1@example.com", { allowance: 40, bonus: 7, now: trialEndingIn(-DAY) });
      const live = await seedCredits(db, "e2@example.com", { allowance: 40, now: trialEndingIn(DAY) });
      expect(await endExpiredTrials(db, { deletion }, NOW)).toBe(1);
      expect(await gone.s.subscription.get()).toMatchObject({ plan: "free", status: "none" });
      expect(await gone.s.creditAccount.get()).toMatchObject({ allowance: 0, bonus: 7 });
      expect((await live.s.subscription.get())!.plan).toBe("trial");
      expect((await live.s.creditAccount.get())!.allowance).toBe(40);
      await assertLedgerMatchesBalance(db);
    } finally {
      await close();
    }
  });

  it("handles at most the limit per run", async () => {
    const { db, close } = await makeTestDb();
    try {
      for (let i = 0; i < 4; i++) await seedCredits(db, `lim${i}@example.com`, { allowance: 1, now: trialEndingIn(-DAY) });
      expect(await endExpiredTrials(db, { deletion }, NOW, 3)).toBe(3);
      expect(await endExpiredTrials(db, { deletion }, NOW, 3)).toBe(1);
    } finally {
      await close();
    }
  });
});

describe("endLapsedPlans", () => {
  it("lapses grace-over and canceled-past-period plans, and nothing before those moments", async () => {
    const { db, close } = await makeTestDb();
    try {
      const grace = await seedCredits(db, "l1@example.com", { plan: "standard", allowance: 30, bonus: 3, now: NOW });
      await grace.s.subscription.update({ status: "past_due", graceEndsAt: new Date(NOW.getTime() - HOUR) });
      const canceled = await seedCredits(db, "l2@example.com", { plan: "plus", allowance: 30, now: NOW });
      await canceled.s.subscription.update({ status: "canceled", currentPeriodEnd: new Date(NOW.getTime() - HOUR) });
      const early = await seedCredits(db, "l3@example.com", { plan: "standard", allowance: 30, now: NOW });
      await early.s.subscription.update({ status: "past_due", graceEndsAt: new Date(NOW.getTime() + DAY) });
      const later = await seedCredits(db, "l4@example.com", { plan: "standard", allowance: 30, now: NOW });
      await later.s.subscription.update({ status: "canceled", currentPeriodEnd: new Date(NOW.getTime() + DAY) });
      expect(await endLapsedPlans(db, { deletion }, NOW)).toBe(2);
      expect((await grace.s.subscription.get())!.plan).toBe("free");
      expect(await grace.s.creditAccount.get()).toMatchObject({ allowance: 0, bonus: 3 });
      expect((await canceled.s.subscription.get())!.plan).toBe("free");
      expect((await early.s.subscription.get())!.plan).toBe("standard");
      expect((await later.s.subscription.get())!.plan).toBe("standard");
      await assertLedgerMatchesBalance(db);
    } finally {
      await close();
    }
  });
});

describe("sendTrialEnding", () => {
  it("sends one reminder inside the 3 days, once, and none for paid or far-off trials", async () => {
    const { db, close } = await makeTestDb();
    try {
      await seedCredits(db, "t1@example.com", { allowance: 10, now: trialEndingIn(3 * DAY - HOUR) });
      await seedCredits(db, "t2@example.com", { allowance: 10, now: trialEndingIn(3 * DAY + HOUR) });
      await seedCredits(db, "t3@example.com", { plan: "standard", allowance: 10, now: NOW });
      const { sent, email } = mailbox();
      expect(await sendTrialEnding(db, withMail(email), NOW)).toBe(1);
      expect(sent).toHaveLength(1);
      expect(sent[0]).toMatchObject({ to: "t1@example.com", template: "trial_ending" });
      expect((sent[0].data as { pricingUrl: string }).pricingUrl).toMatch(/\/pricing$/);
      expect(await sendTrialEnding(db, withMail(email), NOW)).toBe(0);
      expect(sent).toHaveLength(1);
      // A day later the second trial is inside the window too.
      expect(await sendTrialEnding(db, withMail(email), new Date(NOW.getTime() + DAY))).toBe(1);
    } finally {
      await close();
    }
  });

  it("does nothing and does not throw with no email driver", async () => {
    const { db, close } = await makeTestDb();
    try {
      await seedCredits(db, "t4@example.com", { allowance: 10, now: trialEndingIn(DAY) });
      expect(await sendTrialEnding(db, { deletion }, NOW)).toBe(0);
      expect(await sendTrialEnding(db, withMail(null), NOW)).toBe(0);
    } finally {
      await close();
    }
  });
});

describe("purgeBillingEvents", () => {
  it("deletes events older than 90 days and keeps newer ones", async () => {
    const { db, close } = await makeTestDb();
    try {
      const base = { provider: "fake", type: "invoice_paid", providerCreatedAt: NOW, outcome: "applied" as const };
      await db.insert(schema.billingEvent).values({ ...base, eventId: "old", processedAt: new Date(NOW.getTime() - 91 * DAY) });
      await db.insert(schema.billingEvent).values({ ...base, eventId: "new", processedAt: new Date(NOW.getTime() - 89 * DAY) });
      expect(await purgeBillingEvents(db, { deletion }, NOW)).toBe(1);
      expect((await db.select().from(schema.billingEvent)).map((r) => r.eventId)).toEqual(["new"]);
    } finally {
      await close();
    }
  });
});

describe("payment failed mail", () => {
  const failed = (eventId: string): BillingEvent => ({ type: "invoice_failed", eventId, createdAt: NOW, customerId: "cus_fake_1", subscriptionId: "sub_fake_1" });

  async function setup() {
    const t = await makeTestDb();
    const user = await seedCredits(t.db, "pf@example.com", { plan: "standard", allowance: 50, now: NOW });
    await user.s.subscription.update({ customerId: "cus_fake_1", subscriptionId: "sub_fake_1" });
    return { ...t, user, billing: memoryBilling(() => NOW) };
  }

  it("is sent after the commit, with the grace date and a link to /settings/plan", async () => {
    const { db, close, user, billing } = await setup();
    try {
      const { sent, email } = mailbox();
      const { body, headers } = signedEvent(failed("evt_f1"), NOW);
      const status = await handleWebhook(db, billing.driver, { rawBody: body, headers }, {
        now: () => NOW,
        apply: applyBillingEvent,
        afterCommit: paymentFailedAfterCommit({ db, email, now: () => NOW }),
      });
      expect(status.status).toBe(200);
      expect(sent).toHaveLength(1);
      expect(sent[0]).toMatchObject({ to: "pf@example.com", template: "payment_failed" });
      const data = sent[0].data as { portalUrl: string; graceEndsOn: string };
      expect(data.portalUrl).toMatch(/\/settings\/plan$/);
      expect(data.graceEndsOn).toBe("17 Dec");
      // A second failure the same day sends no second mail.
      expect(await sendPaymentFailed({ db, email, now: () => NOW }, user.userId, new Date(NOW.getTime() + 7 * DAY))).toBe(false);
    } finally {
      await close();
    }
  });

  it("sends nothing when the apply throws", async () => {
    const { db, close, billing } = await setup();
    try {
      const { sent } = mailbox();
      const { body, headers } = signedEvent(failed("evt_f2"), NOW);
      const status = await handleWebhook(db, billing.driver, { rawBody: body, headers }, {
        now: () => NOW,
        apply: async () => {
          throw new Error("boom");
        },
        afterCommit: async () => {
          sent.push({} as EmailMessage);
        },
      });
      expect(status.status).toBe(500);
      expect(sent).toHaveLength(0);
    } finally {
      await close();
    }
  });
});

describe("tick", () => {
  it("lists each billing step with a count", async () => {
    const { db, close } = await makeTestDb();
    try {
      const counts = await runTick(db, { deletion }, NOW);
      for (const name of ["endExpiredTrials", "endLapsedPlans", "sendTrialEnding", "purgeBillingEvents"]) {
        expect(STEPS.map((s) => s.name)).toContain(name);
        expect(counts[name]).toBe(0);
      }
    } finally {
      await close();
    }
  });
});
