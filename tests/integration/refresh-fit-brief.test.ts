import { describe, expect, it, vi } from "vitest";
import { makeTestDb, createTestUser } from "../helpers/db";
import { seedProfile } from "../helpers/profile";
import { seedOpportunity } from "../helpers/opportunity-fixture";
import { northwindResume } from "../helpers/resume-fixtures";
import { createFakeDriver } from "@/lib/ai/fake";
import { upsertArtifacts } from "@/lib/artifacts/upsert";
import type { Meter } from "@/lib/credits/meter";
import { scoped, type Scoped } from "@/lib/db/scoped";
import { runGeneration } from "@/lib/generate/run";
import type { GenerateDeps } from "@/lib/generate/start";
import { START_MESSAGES } from "@/lib/generate/messages";
import { loadWhatsNew } from "@/lib/research/panel";
import { listRefreshRequests, requestRefresh, REFRESH_TASKS, startFitBriefRefresh } from "@/lib/research/refresh";
import { ok } from "@/lib/result";
import { expectOk } from "../helpers/result";

const NOW = new Date("2026-11-22T10:00:00Z");
const POSTING = "Company: Northwind Traders\nRole: Product Designer\n\nOwn the shipment tracking dashboard end to end.";

function makeDeps(over: Partial<GenerateDeps> = {}) {
  const reserve = vi.fn(async () => ok({ reservationId: "r1", credits: 4 }));
  const refund = vi.fn(async () => ok({ refunded: 4 }));
  const meter: Meter = { reserve: reserve as Meter["reserve"], refund: refund as Meter["refund"] };
  const deps: GenerateDeps = { ai: createFakeDriver(), meter, now: () => NOW, modelWrite: "fake-writer", gate: async () => ({ ok: true }), ...over };
  return { deps, reserve, refund };
}

async function setup(posting: string | null = POSTING) {
  const { db, close } = await makeTestDb();
  const user = await createTestUser(db, `rfb-${Math.random().toString(36).slice(2)}@example.com`);
  const s = scoped(db, user.id);
  await seedProfile(s, { resumeMd: northwindResume() });
  const job = await seedOpportunity(s, { companyName: "Northwind Traders", roleTitle: "Product Designer" });
  if (posting !== null) await s.opportunity.update(job.id, { postingMd: posting, postingCapturedAt: new Date("2026-11-01T00:00:00Z") });
  const opportunity = (await s.opportunity.getById(job.id))!;
  return { close, s, jobId: job.id, companyId: opportunity.companyId };
}

const pushBrief = (s: Scoped, jobId: string, body: string) =>
  upsertArtifacts(s, jobId, [{ key: "fit-brief", kind: "fit_brief", title: "Fit brief", scope: "opportunity", stage: null, bodyMd: body }], { origin: "pushed" });

describe("startFitBriefRefresh", () => {
  it("starts Hosted's fit_brief task, reserves the credits and passes no note", async () => {
    const { close, s, jobId } = await setup();
    try {
      const { deps, reserve } = makeDeps();
      const result = expectOk(await startFitBriefRefresh(s, deps, jobId));
      expect(REFRESH_TASKS.fit_brief).toBe("fit_brief");
      const row = (await s.generation.getById(result.runId))!;
      expect(row).toMatchObject({ task: "fit_brief", status: "running", runner: "app", credits: 4, artifactKey: "fit-brief" });
      expect((row.inputs as { note: string | null }).note).toBeNull();
      expect(reserve).toHaveBeenCalledTimes(1);
    } finally {
      await close();
    }
  });

  it("with the fake driver the run writes a generated version that ends an open request", async () => {
    const { close, s, jobId, companyId } = await setup();
    try {
      expectOk(await pushBrief(s, jobId, "# Fit brief\n\nOld text"));
      expectOk(await requestRefresh(s, { opportunityId: jobId }, "fit-brief", { note: "Look at pay" }));
      expect(await listRefreshRequests(s, { opportunityId: jobId, companyId })).toHaveLength(1);

      const { deps } = makeDeps();
      const { runId } = expectOk(await startFitBriefRefresh(s, deps, jobId));
      await runGeneration(s, runId, deps);

      expect(await s.generation.getById(runId)).toMatchObject({ status: "done", artifactKey: "fit-brief" });
      const latest = (await s.artifact.getLatest({ opportunityId: jobId }, "fit-brief"))!;
      expect(latest).toMatchObject({ origin: "generated", version: 2, kind: "fit_brief" });
      expect(await listRefreshRequests(s, { opportunityId: jobId, companyId })).toEqual([]);
    } finally {
      await close();
    }
  });

  it("the what's new panel has lines for the generated version", async () => {
    const { close, s, jobId, companyId } = await setup();
    try {
      expectOk(await pushBrief(s, jobId, "# Fit brief\n\nOld text"));
      const { deps } = makeDeps();
      const { runId } = expectOk(await startFitBriefRefresh(s, deps, jobId));
      await runGeneration(s, runId, deps);
      const panel = await loadWhatsNew(s, { opportunityId: jobId }, companyId, "fit-brief", 2);
      expect(panel).not.toBeNull();
      expect(panel!.baseVersion).toBe(1);
      expect(panel!.lines.length).toBeGreaterThan(0);
    } finally {
      await close();
    }
  });

  it("a failed run refunds once and leaves the old version and the request alone", async () => {
    const { close, s, jobId, companyId } = await setup(`${POSTING}\nFake fail: ai_error`);
    try {
      expectOk(await pushBrief(s, jobId, "# Fit brief\n\nOld text"));
      expectOk(await requestRefresh(s, { opportunityId: jobId }, "fit-brief", { note: null }));
      const { deps, refund } = makeDeps();
      const { runId } = expectOk(await startFitBriefRefresh(s, deps, jobId));
      await runGeneration(s, runId, deps);
      expect(await s.generation.getById(runId)).toMatchObject({ status: "failed", errorCode: "ai_error" });
      expect(refund).toHaveBeenCalledTimes(1);
      expect((await s.artifact.getLatest({ opportunityId: jobId }, "fit-brief"))!.version).toBe(1);
      expect(await listRefreshRequests(s, { opportunityId: jobId, companyId })).toHaveLength(1);
    } finally {
      await close();
    }
  });

  it("refuses with Hosted's codes and charges nothing: ai_off, no_posting, no_resume, no_credits, busy", async () => {
    const { close, s, jobId } = await setup();
    try {
      const off = makeDeps({ ai: null });
      expect(await startFitBriefRefresh(s, off.deps, jobId)).toMatchObject({ ok: false, code: "ai_off" });

      const broke = makeDeps();
      broke.reserve.mockResolvedValueOnce({ ok: false, code: "no_credits", message: "no" } as never);
      const noCredits = await startFitBriefRefresh(s, broke.deps, jobId);
      expect(noCredits).toMatchObject({ ok: false, code: "no_credits" });
      if (!noCredits.ok) expect(noCredits.message).toBe(START_MESSAGES.no_credits);
      expect(await s.generation.listForOpportunity(jobId, 10)).toEqual([]);

      await s.opportunity.update(jobId, { postingMd: null });
      expect(await startFitBriefRefresh(s, makeDeps().deps, jobId)).toMatchObject({ ok: false, code: "no_posting" });
      await s.opportunity.update(jobId, { postingMd: POSTING });
      await s.profile.upsert({ headline: null, resumeMd: null, timezone: "UTC", preferences: {} });
      expect(await startFitBriefRefresh(s, makeDeps().deps, jobId)).toMatchObject({ ok: false, code: "no_resume" });
      expect(await s.generation.listForOpportunity(jobId, 10)).toEqual([]);

      await seedProfile(s, { resumeMd: northwindResume() });
      const first = makeDeps();
      const a = expectOk(await startFitBriefRefresh(s, first.deps, jobId));
      const again = expectOk(await startFitBriefRefresh(s, first.deps, jobId));
      expect(again.runId).toBe(a.runId);
      expect(first.reserve).toHaveBeenCalledTimes(1);
    } finally {
      await close();
    }
  });
});
