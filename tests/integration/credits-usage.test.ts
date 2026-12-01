import { describe, expect, it } from "vitest";
import { makeTestDb, createTestUser } from "../helpers/db";
import { scoped } from "@/lib/db/scoped";
import { startTrial } from "@/lib/billing/state";
import { seedCredits, T0 } from "../helpers/ledger";
import { getBalance } from "@/lib/credits/balance";
import { dailyQuotas, usageLines } from "@/lib/credits/usage";
import { dbMeter } from "@/lib/credits/meter";
import { grantCredits } from "@/lib/credits/ledger";
import { createOpportunity } from "@/lib/pipeline/create";

const meter = dbMeter({ globalCap: () => 100_000 });

describe("getBalance", () => {
  it("is null when credits are off and reads the account when on", async () => {
    const { db, close } = await makeTestDb();
    try {
      const { s } = await seedCredits(db, "b1@example.com", { allowance: 100, bonus: 5 });
      expect(await getBalance(s, T0, { enabled: false })).toBeNull();
      expect(await getBalance(s, T0, { enabled: true })).toMatchObject({
        allowance: 100,
        bonus: 5,
        periodAllowance: 100,
        plan: "trial",
        suspended: false,
      });
    } finally {
      await close();
    }
  });
});

describe("usageLines", () => {
  it("tells the ledger in words, newest first", async () => {
    const { db, close } = await makeTestDb();
    try {
      const user = await createTestUser(db, "u1@example.com");
      const userId = user.id;
      await startTrial(db, userId, new Date("2026-11-01T10:00:00Z"));
      const s = scoped(db, userId);
      const created = await createOpportunity(s, { companyName: "Northwind Traders", roleTitle: "Product Designer" });
      if (!created.ok) throw new Error(created.message);
      const gen = await s.generation.insert({ task: "tailored_cv", opportunityId: created.data.id });
      const when = new Date("2026-11-05T10:00:00Z");
      const cv = await meter.reserve(db, { userId, task: "tailored_cv", generationId: gen.id, now: when });
      if (!cv.ok) throw new Error("reserve failed");
      await meter.refund(db, { userId, ref: { reservationId: cv.data.reservationId }, now: new Date("2026-11-05T10:05:00Z") });
      await meter.reserve(db, { userId, task: "score_fit", now: new Date("2026-11-06T10:00:00Z") });
      await grantCredits(s, { bucket: "bonus", amount: 25, kind: "comp", ref: "admin:1", actor: "admin", now: new Date("2026-11-07T10:00:00Z") });
      const lines = await usageLines(s, new Date("2026-11-10T10:00:00Z"));
      expect(lines.map((l) => l.text)).toEqual([
        "Added by support, 25 credits",
        "Fit score, 1 credit",
        "Refund: Tailored CV, Product Designer at Northwind Traders, 6 credits",
        "Tailored CV, Product Designer at Northwind Traders, 6 credits",
        "Trial credits, 100 credits",
      ]);
    } finally {
      await close();
    }
  });

  it("omits rows older than 30 days and names a removed job", async () => {
    const { db, close } = await makeTestDb();
    try {
      const { s, userId } = await seedCredits(db, "u2@example.com", { allowance: 20, plan: "plus", now: new Date("2026-09-01T10:00:00Z") });
      const gen = await s.generation.insert({ task: "tailored_cv" });
      const cv = await meter.reserve(db, { userId, task: "tailored_cv", generationId: gen.id, now: new Date("2026-11-05T10:00:00Z") });
      expect(cv.ok).toBe(true);
      const lines = await usageLines(s, new Date("2026-11-10T10:00:00Z"));
      expect(lines.map((l) => l.text)).toEqual(["Tailored CV, a removed job, 6 credits"]);
    } finally {
      await close();
    }
  });
});

describe("dailyQuotas", () => {
  it("counts today's runs per task net of refunds, and tts in characters", async () => {
    const { db, close } = await makeTestDb();
    try {
      const { s, userId } = await seedCredits(db, "q1@example.com", { allowance: 100, plan: "plus" });
      await meter.reserve(db, { userId, task: "score_fit", now: T0 });
      await meter.reserve(db, { userId, task: "score_fit", now: T0 });
      const tts = await meter.reserve(db, { userId, task: "tts", units: 3000, now: T0 });
      if (!tts.ok) throw new Error("reserve failed");
      const quotas = await dailyQuotas(s, T0);
      expect(quotas.find((q) => q.task === "score_fit")).toMatchObject({ used: 2, cap: 60, unit: "runs" });
      expect(quotas.find((q) => q.task === "tts")).toMatchObject({ used: 3000, cap: 120_000, unit: "characters" });
      expect(quotas.find((q) => q.task === "tailored_cv")).toMatchObject({ used: 0 });
    } finally {
      await close();
    }
  });
});
