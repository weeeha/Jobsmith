import { describe, expect, it } from "vitest";
import { makeTestDb } from "../helpers/db";
import { assertLedgerMatchesBalance, seedCredits, T0 } from "../helpers/ledger";
import { dbMeter } from "@/lib/credits/meter";
import { globalUsage, takeFromGlobalDay } from "@/lib/credits/global-day";
import { debitCredits } from "@/lib/credits/ledger";
import * as schema from "@/lib/db/schema";
import { scoped } from "@/lib/db/scoped";
import { eq } from "drizzle-orm";

const meter = dbMeter({ globalCap: () => 100_000 });
const DAY = "2026-11-10";

async function balance(s: ReturnType<typeof scoped>) {
  const a = await s.creditAccount.get();
  return (a?.allowance ?? 0) + (a?.bonus ?? 0);
}

describe("dbMeter.reserve", () => {
  it("spends credits task by task and refuses at zero without writing", async () => {
    const { db, close } = await makeTestDb();
    try {
      const { userId, s } = await seedCredits(db, "r1@example.com", { allowance: 10 });
      const a = await meter.reserve(db, { userId, task: "fit_brief", now: T0 });
      expect(a.ok && a.data.credits).toBe(4);
      expect(await balance(s)).toBe(6);
      expect((await meter.reserve(db, { userId, task: "tailored_cv", now: T0 })).ok).toBe(true);
      expect(await balance(s)).toBe(0);
      const rowsBefore = (await s.creditLedger.listAll()).length;
      const usageBefore = await globalUsage(db, DAY);
      const refused = await meter.reserve(db, { userId, task: "score_fit", now: T0 });
      expect(refused).toMatchObject({ ok: false, code: "no_credits" });
      expect((await s.creditLedger.listAll()).length).toBe(rowsBefore);
      expect(await globalUsage(db, DAY)).toBe(usageBefore);
      await assertLedgerMatchesBalance(db);
    } finally {
      await close();
    }
  });

  it("stores the generation id on every debit row", async () => {
    const { db, close } = await makeTestDb();
    try {
      const { userId, s } = await seedCredits(db, "r2@example.com", { allowance: 3, bonus: 3 });
      const user = userId;
      const gen = await s.generation.insert({ task: "tailored_cv" });
      const r = await meter.reserve(db, { userId: user, task: "tailored_cv", generationId: gen.id, now: T0 });
      expect(r.ok).toBe(true);
      const rows = await s.creditLedger.listByGeneration(gen.id);
      expect(rows).toHaveLength(2);
      expect(rows.every((row) => row.kind === "debit")).toBe(true);
      await assertLedgerMatchesBalance(db);
    } finally {
      await close();
    }
  });

  describe("order of refusals", () => {
    it("suspended comes before everything", async () => {
      const { db, close } = await makeTestDb();
      try {
        const { userId, s } = await seedCredits(db, "o1@example.com", { allowance: 100 });
        await s.creditAccount.update({ suspendedAt: T0, suspendedReason: "abuse" });
        const r = await dbMeter({ globalCap: () => 0 }).reserve(db, { userId, task: "fit_brief", now: T0 });
        expect(r).toMatchObject({ ok: false, code: "suspended" });
        expect(await balance(s)).toBe(100);
      } finally {
        await close();
      }
    });

    it("cap_task_day comes before cap_day, cap_global and no_credits", async () => {
      const { db, close } = await makeTestDb();
      try {
        const { userId, s } = await seedCredits(db, "o2@example.com", { allowance: 1000, plan: "standard" });
        for (let i = 0; i < 8; i++) await meter.reserve(db, { userId, task: "question_bank", now: T0 });
        const hit = await dbMeter({ globalCap: () => 1 }).reserve(db, { userId, task: "question_bank", now: T0 });
        expect(hit).toMatchObject({ ok: false, code: "cap_task_day" });
        void s;
      } finally {
        await close();
      }
    });

    it("cap_day comes before cap_global and no_credits", async () => {
      const { db, close } = await makeTestDb();
      try {
        const { userId, s } = await seedCredits(db, "o3@example.com", { allowance: 40, plan: "trial" });
        // The trial plan's daily cap is 40: spend it, then one more credit.
        await debitCredits(s, { task: "score_fit", generationId: null, reservationId: crypto.randomUUID(), amount: 40, now: T0 });
        const r = await dbMeter({ globalCap: () => 0 }).reserve(db, { userId, task: "score_fit", now: T0 });
        expect(r).toMatchObject({ ok: false, code: "cap_day" });
      } finally {
        await close();
      }
    });

    it("cap_global comes before no_credits", async () => {
      const { db, close } = await makeTestDb();
      try {
        const { userId } = await seedCredits(db, "o4@example.com", { allowance: 0 });
        const r = await dbMeter({ globalCap: () => 0 }).reserve(db, { userId, task: "fit_brief", now: T0 });
        expect(r).toMatchObject({ ok: false, code: "cap_global" });
      } finally {
        await close();
      }
    });
  });

  describe("caps", () => {
    it("question_bank allows eight reservations a day and the ninth is refused", async () => {
      const { db, close } = await makeTestDb();
      try {
        const { userId } = await seedCredits(db, "c1@example.com", { allowance: 1000, plan: "plus" });
        for (let i = 0; i < 8; i++) {
          expect((await meter.reserve(db, { userId, task: "question_bank", now: T0 })).ok).toBe(true);
        }
        expect(await meter.reserve(db, { userId, task: "question_bank", now: T0 })).toMatchObject({
          ok: false,
          code: "cap_task_day",
        });
        // The next UTC day starts a new count.
        expect((await meter.reserve(db, { userId, task: "question_bank", now: new Date("2026-11-11T00:00:00Z") })).ok).toBe(true);
      } finally {
        await close();
      }
    });

    it("a refunded reservation does not count toward the task cap", async () => {
      const { db, close } = await makeTestDb();
      try {
        const { userId, s } = await seedCredits(db, "c2@example.com", { allowance: 1000, plan: "plus" });
        for (let i = 0; i < 8; i++) {
          const r = await meter.reserve(db, { userId, task: "question_bank", now: T0 });
          if (i === 0 && r.ok) {
            // Mirror what a refund writes: positive rows with the same reservation and task.
            const debit = await s.creditLedger.listByReservation(r.data.reservationId);
            await s.creditLedger.insertMany(
              debit.map((d) => ({
                kind: "refund" as const,
                bucket: d.bucket,
                delta: -d.delta,
                task: d.task,
                reservationId: d.reservationId,
                periodId: d.periodId,
                balanceAfter: d.balanceAfter - d.delta,
                actor: "system" as const,
                createdAt: T0,
              })),
            );
            const account = await s.creditAccount.get();
            await s.creditAccount.update({ allowance: (account?.allowance ?? 0) + 12 });
          }
        }
        expect((await meter.reserve(db, { userId, task: "question_bank", now: T0 })).ok).toBe(true);
      } finally {
        await close();
      }
    });

    it("tts is capped in characters from net credits spent today", async () => {
      const { db, close } = await makeTestDb();
      try {
        const { userId, s } = await seedCredits(db, "c3@example.com", { allowance: 1000, plan: "plus" });
        await debitCredits(s, { task: "tts", generationId: null, reservationId: crypto.randomUUID(), amount: 357, now: T0 });
        expect(await meter.reserve(db, { userId, task: "tts", units: 2000, now: T0 })).toMatchObject({
          ok: false,
          code: "cap_task_day",
        });
        const ok = await meter.reserve(db, { userId, task: "tts", units: 1000, now: T0 });
        expect(ok.ok && ok.data.credits).toBe(3);
      } finally {
        await close();
      }
    });

    it("a plan with no daily cap is not stopped by cap_day, and with no balance gets no_credits (D15)", async () => {
      const { db, close } = await makeTestDb();
      try {
        const { userId, s } = await seedCredits(db, "c4@example.com", { plan: "free", bonus: 4 });
        expect((await meter.reserve(db, { userId, task: "fit_brief", now: T0 })).ok).toBe(true);
        expect(await meter.reserve(db, { userId, task: "score_fit", now: T0 })).toMatchObject({ ok: false, code: "no_credits" });
        expect(await balance(s)).toBe(0);
      } finally {
        await close();
      }
    });
  });

  describe("global cap", () => {
    it("refuses a reservation that would pass the cap and writes nothing", async () => {
      const { db, close } = await makeTestDb();
      try {
        const { userId, s } = await seedCredits(db, "g1@example.com", { allowance: 50 });
        const capped = dbMeter({ globalCap: () => 10 });
        await takeFromGlobalDay(db, { day: DAY, amount: 8, cap: 10 });
        expect(await capped.reserve(db, { userId, task: "fit_brief", now: T0 })).toMatchObject({ ok: false, code: "cap_global" });
        expect(await globalUsage(db, DAY)).toBe(8);
        expect(await balance(s)).toBe(50);
        await db.update(schema.usageDay).set({ credits: 6 }).where(eq(schema.usageDay.day, DAY));
        expect((await capped.reserve(db, { userId, task: "fit_brief", now: T0 })).ok).toBe(true);
        expect(await globalUsage(db, DAY)).toBe(10);
        await assertLedgerMatchesBalance(db);
      } finally {
        await close();
      }
    });

    it("a refusal for no_credits leaves usage_day unchanged", async () => {
      const { db, close } = await makeTestDb();
      try {
        const { userId } = await seedCredits(db, "g2@example.com", { allowance: 1 });
        expect(await meter.reserve(db, { userId, task: "fit_brief", now: T0 })).toMatchObject({ ok: false, code: "no_credits" });
        expect(await globalUsage(db, DAY)).toBe(0);
      } finally {
        await close();
      }
    });
  });

  it("creates a Free account for a user with none (D18) and refuses with no_credits", async () => {
    const { db, close } = await makeTestDb();
    try {
      const { createTestUser } = await import("../helpers/db");
      const user = await createTestUser(db, "d18@example.com");
      const r = await meter.reserve(db, { userId: user.id, task: "score_fit", now: T0 });
      expect(r).toMatchObject({ ok: false, code: "no_credits" });
      expect(await db.select().from(schema.subscription)).toHaveLength(1);
      expect(await db.select().from(schema.creditAccount)).toHaveLength(1);
      expect(await db.select().from(schema.creditLedger)).toHaveLength(0);
      expect((await scoped(db, user.id).subscription.get())?.plan).toBe("free");
    } finally {
      await close();
    }
  });

  it("a cost of zero writes nothing and returns credits 0", async () => {
    const { db, close } = await makeTestDb();
    try {
      const { userId, s } = await seedCredits(db, "z1@example.com", { allowance: 5 });
      const r = await meter.reserve(db, { userId, task: "tts", units: 0, now: T0 });
      expect(r.ok && r.data.credits).toBe(0);
      expect(await s.creditLedger.listAll()).toHaveLength(1);
      expect(await globalUsage(db, DAY)).toBe(0);
    } finally {
      await close();
    }
  });

  it("two parallel reservations against a balance covering one: exactly one wins", async () => {
    const { db, close } = await makeTestDb();
    try {
      const { userId } = await seedCredits(db, "p1@example.com", { allowance: 6 });
      const results = await Promise.all([
        meter.reserve(db, { userId, task: "tailored_cv", now: T0 }),
        meter.reserve(db, { userId, task: "tailored_cv", now: T0 }),
      ]);
      expect(results.filter((r) => r.ok)).toHaveLength(1);
      expect(results.filter((r) => !r.ok && r.code === "no_credits")).toHaveLength(1);
      expect(await globalUsage(db, DAY)).toBe(6);
      await assertLedgerMatchesBalance(db);
    } finally {
      await close();
    }
  });
});
