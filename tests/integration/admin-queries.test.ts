import { describe, expect, it } from "vitest";
import { makeTestDb, createTestUser } from "../helpers/db";
import { seedCredits, T0 } from "../helpers/ledger";
import { dbMeter } from "@/lib/credits/meter";
import { overview, searchUsers, userDetail } from "@/lib/admin/queries";
import * as schema from "@/lib/db/schema";
import { scoped } from "@/lib/db/scoped";
import { startTrial } from "@/lib/billing/state";

const NOW = new Date("2026-11-10T12:00:00Z");
const meter = dbMeter({ globalCap: () => 100_000 });

describe("overview", () => {
  it("counts sign-ups per day with the verified share, trials, paid plans and today's credits", async () => {
    const { db, close } = await makeTestDb();
    try {
      const a = await createTestUser(db, "o-a@example.com");
      const b = await createTestUser(db, "o-b@example.com");
      await db.update(schema.user).set({ emailVerified: true, createdAt: new Date("2026-11-10T08:00:00Z") });
      await db.update(schema.user).set({ emailVerified: false }).where((await import("drizzle-orm")).eq(schema.user.id, b.id));
      await startTrial(db, a.id, T0);
      const paid = await seedCredits(db, "o-c@example.com", { allowance: 50, plan: "standard" });
      await meter.reserve(db, { userId: paid.userId, task: "fit_brief", now: NOW });
      await meter.reserve(db, { userId: paid.userId, task: "fit_brief", now: NOW });
      const failing = await scoped(db, paid.userId).generation.insert({ task: "fit_brief", status: "failed", errorCode: "ai_timeout", startedAt: NOW });
      void failing;
      await db.insert(schema.deletionJob).values([
        { userHash: "a".repeat(16), status: "pending" },
        { userHash: "b".repeat(16), status: "failed" },
        { userHash: "c".repeat(16), status: "verified" },
      ]);
      const data = await overview(db, NOW, 20_000);
      expect(data.signups).toHaveLength(30);
      expect(data.signups.at(-1)).toMatchObject({ day: "2026-11-10" });
      expect(data.signups.at(-1)!.signups).toBeGreaterThanOrEqual(2);
      expect(data.verifiedShare).toBeGreaterThan(0);
      expect(data.verifiedShare).toBeLessThan(1);
      expect(data.activeTrials).toBe(1);
      expect(data.paid).toEqual({ standard: 1, plus: 0 });
      expect(data.creditsToday).toBe(8);
      expect(data.globalCap).toBe(20_000);
      expect(data.monthByTask).toEqual([{ task: "fit_brief", credits: 8 }]);
      expect(data.failedToday).toEqual([{ code: "ai_timeout", count: 1 }]);
      expect(data.deletions).toEqual({ pending: 1, failed: 1 });
    } finally {
      await close();
    }
  });
});

describe("searchUsers and userDetail", () => {
  it("finds an account by part of its address and tells its plan and suspension", async () => {
    const { db, close } = await makeTestDb();
    try {
      const { userId, s } = await seedCredits(db, "stranger@example.com", { allowance: 5 });
      await createTestUser(db, "someone-else@example.com");
      await s.creditAccount.update({ suspendedAt: NOW, suspendedReason: "abuse" });
      const found = await searchUsers(db, "stranger", 10);
      expect(found).toHaveLength(1);
      expect(found[0]).toMatchObject({ id: userId, email: "stranger@example.com", plan: "trial", suspended: true });
      expect(await searchUsers(db, "%", 10)).toHaveLength(0);
      expect((await searchUsers(db, "", 10)).length).toBe(2);
    } finally {
      await close();
    }
  });

  it("returns at most 50 ledger rows and 50 generations, with only metadata keys", async () => {
    const { db, close } = await makeTestDb();
    try {
      const { userId, s } = await seedCredits(db, "detail@example.com", { allowance: 500, plan: "plus" });
      for (let i = 0; i < 60; i++) {
        await meter.reserve(db, { userId, task: "score_fit", now: new Date(NOW.getTime() + i * 1000) });
        await s.generation.insert({ task: "fit_brief", output: { text: "secret draft" }, inputs: { note: "private" } });
      }
      const detail = await userDetail(db, userId);
      expect(detail?.ledger).toHaveLength(50);
      expect(detail?.generations).toHaveLength(50);
      expect(Object.keys(detail!.ledger[0]).sort()).toEqual(["actor", "balanceAfter", "bucket", "createdAt", "delta", "kind", "task", "units"]);
      expect(Object.keys(detail!.generations[0]).sort()).toEqual([
        "credits",
        "errorCode",
        "inputTokens",
        "modelId",
        "ms",
        "outputTokens",
        "startedAt",
        "status",
        "task",
      ]);
      expect(JSON.stringify(detail)).not.toContain("secret draft");
      expect(JSON.stringify(detail)).not.toContain("private");
      expect(Object.keys(detail!.subscription!).sort()).toEqual(["cancelAtPeriodEnd", "currentPeriodEnd", "plan", "status", "trialEndsAt"]);
      expect(await userDetail(db, "no-such-user")).toBeNull();
    } finally {
      await close();
    }
  });
});
