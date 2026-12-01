import { describe, expect, it } from "vitest";
import { makeTestDb, createTestUser } from "../helpers/db";
import { seedProfile } from "../helpers/profile";
import { seedOpportunity } from "../helpers/opportunity-fixture";
import { assertLedgerMatchesBalance, seedCreditsFor } from "../helpers/ledger";
import { createFakeDriver } from "@/lib/ai/fake";
import { dbMeter } from "@/lib/credits/meter";
import { globalUsage } from "@/lib/credits/global-day";
import { scoped, type Scoped } from "@/lib/db/scoped";
import { runGeneration, settleStalled } from "@/lib/generate/run";
import { startGeneration, type GenerateDeps, type StartInput } from "@/lib/generate/start";
import { northwindResume } from "../helpers/resume-fixtures";

const NOW = new Date("2026-11-22T10:00:00Z");
const POSTING = "Company: Northwind Traders\nRole: Product Designer\n\nOwn the shipment tracking dashboard end to end.";

function makeDeps(over: Partial<GenerateDeps> = {}): GenerateDeps {
  return {
    ai: createFakeDriver(),
    meter: dbMeter({ globalCap: () => 100_000 }),
    now: () => NOW,
    modelWrite: "fake-writer",
    gate: async () => ({ ok: true }),
    ...over,
  };
}

async function setup(credits: Parameters<typeof seedCreditsFor>[2], posting = POSTING) {
  const { db, close } = await makeTestDb();
  const user = await createTestUser(db, `metered-${Math.random().toString(36).slice(2)}@example.com`);
  const s = scoped(db, user.id);
  await seedProfile(s, { resumeMd: northwindResume() });
  const job = await seedOpportunity(s, { companyName: "Northwind Traders", roleTitle: "Product Designer" });
  await s.opportunity.update(job.id, { postingMd: posting });
  await seedCreditsFor(db, user.id, { now: NOW, ...credits });
  return { db, close, s, jobId: job.id };
}

const balance = async (s: Scoped) => {
  const a = await s.creditAccount.get();
  return (a?.allowance ?? 0) + (a?.bonus ?? 0);
};

async function startAndRun(s: Scoped, deps: GenerateDeps, input: StartInput) {
  const result = await startGeneration(s, input, deps);
  if (result.ok) await runGeneration(s, result.data.generationId, deps);
  return result;
}

describe("generation with the database meter", () => {
  it("spends 6 for a CV, refuses a second one, and a fit brief still fits in the rest", async () => {
    const { db, close, s, jobId } = await setup({ allowance: 10 });
    try {
      const deps = makeDeps();
      const first = await startAndRun(s, deps, { task: "tailored_cv", opportunityId: jobId });
      expect(first).toMatchObject({ ok: true, data: { credits: 6 } });
      if (!first.ok) return;
      const row = await s.generation.getById(first.data.generationId);
      expect(row).toMatchObject({ status: "done", credits: 6 });
      expect((await s.creditLedger.listByGeneration(row!.id)).every((r) => r.generationId === row!.id)).toBe(true);
      expect(await balance(s)).toBe(4);

      const rowsBefore = (await s.generation.listForOpportunity(jobId, 50)).length;
      const second = await startGeneration(s, { task: "tailored_cv", opportunityId: jobId }, deps);
      expect(second).toMatchObject({ ok: false, code: "no_credits" });
      expect((await s.generation.listForOpportunity(jobId, 50)).length).toBe(rowsBefore);
      expect(await balance(s)).toBe(4);

      const brief = await startAndRun(s, deps, { task: "fit_brief", opportunityId: jobId });
      expect(brief.ok).toBe(true);
      expect(await balance(s)).toBe(0);
      await assertLedgerMatchesBalance(db);
    } finally {
      await close();
    }
  });

  it("refunds a failed run", async () => {
    const { db, close, s, jobId } = await setup({ allowance: 10 }, `${POSTING}\nFake fail: ai_timeout`);
    try {
      const deps = makeDeps();
      const result = await startAndRun(s, deps, { task: "tailored_cv", opportunityId: jobId });
      expect(result.ok).toBe(true);
      if (!result.ok) return;
      expect(await s.generation.getById(result.data.generationId)).toMatchObject({ status: "failed", errorCode: "ai_timeout" });
      expect(await balance(s)).toBe(10);
      expect(await globalUsage(db, "2026-11-22")).toBe(0);
      await assertLedgerMatchesBalance(db);
    } finally {
      await close();
    }
  });

  it("a stalled run settled by the sweep is refunded once", async () => {
    const { db, close, s, jobId } = await setup({ allowance: 10 });
    try {
      const deps = makeDeps();
      const started = await startGeneration(s, { task: "tailored_cv", opportunityId: jobId }, deps);
      if (!started.ok) throw new Error("start failed");
      expect(await balance(s)).toBe(4);
      const later = makeDeps({ now: () => new Date(NOW.getTime() + 7 * 60_000) });
      expect(await settleStalled(s, later)).toBe(1);
      expect(await balance(s)).toBe(10);
      expect(await settleStalled(s, later)).toBe(0);
      expect(await balance(s)).toBe(10);
      await assertLedgerMatchesBalance(db);
    } finally {
      await close();
    }
  });

  it("allows fifteen cover letters a day and refuses the sixteenth with no row", async () => {
    const { db, close, s, jobId } = await setup({ allowance: 1000, plan: "plus" });
    try {
      const deps = makeDeps();
      for (let i = 0; i < 15; i++) {
        const r = await startAndRun(s, deps, { task: "cover_letter", opportunityId: jobId, note: `take ${i}` });
        expect(r.ok).toBe(true);
      }
      const rows = (await s.generation.listForOpportunity(jobId, 100)).length;
      const sixteenth = await startGeneration(s, { task: "cover_letter", opportunityId: jobId, note: "take 15" }, deps);
      expect(sixteenth).toMatchObject({ ok: false, code: "cap_task_day" });
      expect((await s.generation.listForOpportunity(jobId, 100)).length).toBe(rows);
      await assertLedgerMatchesBalance(db);
    } finally {
      await close();
    }
  }, 60_000);

  it("refuses a suspended account and a reached global cap, writing no row", async () => {
    const { db, close, s, jobId } = await setup({ allowance: 50 });
    try {
      await s.creditAccount.update({ suspendedAt: NOW, suspendedReason: "abuse" });
      const suspended = await startGeneration(s, { task: "fit_brief", opportunityId: jobId }, makeDeps());
      expect(suspended).toMatchObject({ ok: false, code: "suspended" });
      await s.creditAccount.update({ suspendedAt: null, suspendedReason: null });
      const capped = await startGeneration(
        s,
        { task: "fit_brief", opportunityId: jobId },
        makeDeps({ meter: dbMeter({ globalCap: () => 3 }) }),
      );
      expect(capped).toMatchObject({ ok: false, code: "cap_global" });
      expect(await s.generation.listForOpportunity(jobId, 10)).toEqual([]);
      expect(await balance(s)).toBe(50);
      await assertLedgerMatchesBalance(db);
    } finally {
      await close();
    }
  });

  it("charges a double click once", async () => {
    const { db, close, s, jobId } = await setup({ allowance: 20 });
    try {
      const deps = makeDeps();
      const [a, b] = await Promise.all([
        startGeneration(s, { task: "tailored_cv", opportunityId: jobId }, deps),
        startGeneration(s, { task: "tailored_cv", opportunityId: jobId }, deps),
      ]);
      expect(a.ok && b.ok).toBe(true);
      if (!a.ok || !b.ok) return;
      expect(a.data.generationId).toBe(b.data.generationId);
      expect([a.data.reused, b.data.reused].sort()).toEqual([false, true]);
      expect(await balance(s)).toBe(14);
      await assertLedgerMatchesBalance(db);
    } finally {
      await close();
    }
  });
});
