import { describe, expect, it, vi } from "vitest";
import { makeTestDb, createTestUser } from "../helpers/db";
import { seedProfile } from "../helpers/profile";
import { seedOpportunity } from "../helpers/opportunity-fixture";
import { createFakeDriver } from "@/lib/ai/fake";
import { freeMeter, type Meter } from "@/lib/credits/meter";
import { scoped } from "@/lib/db/scoped";
import { runGeneration, settleStalled } from "@/lib/generate/run";
import { startGeneration, type GenerateDeps } from "@/lib/generate/start";
import { ok } from "@/lib/result";
import { northwindResume } from "../helpers/resume-fixtures";

const NOW = new Date("2026-11-22T10:00:00Z");
const minutesAgo = (n: number) => new Date(NOW.getTime() - n * 60_000);

async function setup() {
  const { db, close } = await makeTestDb();
  const user = await createTestUser(db, "stalled@example.com");
  const s = scoped(db, user.id);
  await seedProfile(s, { resumeMd: northwindResume() });
  const job = await seedOpportunity(s, { companyName: "Northwind Traders", roleTitle: "Product Designer" });
  await s.opportunity.update(job.id, { postingMd: "Company: Northwind Traders\nRole: Product Designer\n\nOwn tracking." });
  const refund = vi.fn(async () => ok({ refunded: 0 }));
  const meter: Meter = { reserve: freeMeter.reserve, refund: refund as Meter["refund"] };
  const deps: GenerateDeps = { ai: createFakeDriver(), meter, now: () => NOW, modelWrite: "fake-writer", gate: async () => ({ ok: true }) };
  return { close, s, jobId: job.id, deps, refund };
}

describe("settleStalled", () => {
  it("fails and refunds a run older than 6 minutes, and leaves a 5 minute one alone", async () => {
    const { close, s, jobId, deps, refund } = await setup();
    try {
      const old = await s.generation.insert({ task: "fit_brief", opportunityId: jobId, startedAt: minutesAgo(7) });
      const recent = await s.generation.insert({ task: "tailored_cv", opportunityId: jobId, startedAt: minutesAgo(5) });
      expect(await settleStalled(s, deps)).toBe(1);
      expect(await s.generation.getById(old.id)).toMatchObject({ status: "failed", errorCode: "gen_stalled" });
      expect((await s.generation.getById(recent.id))?.status).toBe("running");
      expect(refund).toHaveBeenCalledTimes(1);
      // A second sweep refunds nothing again.
      expect(await settleStalled(s, deps)).toBe(0);
      expect(refund).toHaveBeenCalledTimes(1);
    } finally {
      await close();
    }
  });

  it("settles at most the limit per call", async () => {
    const { close, s, jobId, deps } = await setup();
    try {
      for (let n = 0; n < 3; n += 1) await s.generation.insert({ task: "fit_brief", opportunityId: jobId, startedAt: minutesAgo(10 + n) });
      expect(await settleStalled(s, deps, 2)).toBe(2);
      expect(await s.generation.countRunning()).toBe(1);
    } finally {
      await close();
    }
  });

  it("makes a late finishing run write nothing", async () => {
    const { close, s, jobId, deps, refund } = await setup();
    try {
      const started = await startGeneration(s, { task: "tailored_cv", opportunityId: jobId }, deps);
      if (!started.ok) throw new Error("should start");
      // The sweep settles the run while its model call is still out.
      const slow = createFakeDriver();
      const original = slow.writeMarkdown.bind(slow);
      slow.writeMarkdown = async (request) => {
        await s.generation.update(started.data.generationId, { startedAt: minutesAgo(8) });
        await settleStalled(s, deps);
        return original(request);
      };
      await runGeneration(s, started.data.generationId, { ...deps, ai: slow });
      expect(await s.generation.getById(started.data.generationId)).toMatchObject({ status: "failed", errorCode: "gen_stalled" });
      expect(await s.artifact.getLatest({ opportunityId: jobId }, "cv")).toBeNull();
      expect((await s.event.listForOpportunity(jobId)).map((e) => e.kind)).not.toContain("artifact_generated");
      expect(refund).toHaveBeenCalledTimes(1);
    } finally {
      await close();
    }
  });
});
