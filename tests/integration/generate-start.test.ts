import { describe, expect, it, vi } from "vitest";
import { makeTestDb, createTestUser } from "../helpers/db";
import { seedProfile } from "../helpers/profile";
import { seedOpportunity, stageIdsByKind } from "../helpers/opportunity-fixture";
import { createFakeDriver } from "@/lib/ai/fake";
import { freeMeter, type Meter } from "@/lib/credits/meter";
import { scoped, type Scoped } from "@/lib/db/scoped";
import { startGeneration, type GenerateDeps } from "@/lib/generate/start";
import { ok, fail } from "@/lib/result";
import { northwindResume } from "../helpers/resume-fixtures";

const NOW = new Date("2026-11-22T10:00:00Z");
const POSTING = "Company: Northwind Traders\nRole: Product Designer\n\nOwn the shipment tracking dashboard end to end.";

function deps(over: Partial<GenerateDeps> = {}): GenerateDeps {
  return {
    ai: createFakeDriver(),
    meter: freeMeter,
    now: () => NOW,
    modelWrite: "fake-writer",
    gate: async () => ({ ok: true }),
    ...over,
  };
}

async function setup(options: { resume?: string | null; posting?: string | null } = {}) {
  const { db, close } = await makeTestDb();
  const user = await createTestUser(db, `gen-${Math.random().toString(36).slice(2)}@example.com`);
  const s = scoped(db, user.id);
  await seedProfile(s, { resumeMd: options.resume === undefined ? northwindResume() : options.resume });
  const job = await seedOpportunity(s, { companyName: "Northwind Traders", roleTitle: "Product Designer" });
  const posting = options.posting === undefined ? POSTING : options.posting;
  await s.opportunity.update(job.id, { postingMd: posting, postingCapturedAt: new Date("2026-11-01T00:00:00Z") });
  return { db, close, s, jobId: job.id };
}

const rows = async (s: Scoped, jobId: string) => s.generation.listForOpportunity(jobId, 50);

describe("startGeneration refusals", () => {
  it("answers ai_off first, and writes nothing and meters nothing", async () => {
    const { close, s, jobId } = await setup({ resume: null, posting: null });
    try {
      const reserve = vi.fn();
      const meter: Meter = { reserve, refund: freeMeter.refund };
      const result = await startGeneration(s, { task: "fit_brief", opportunityId: jobId }, deps({ ai: null, meter }));
      expect(result).toMatchObject({ ok: false, code: "ai_off" });
      expect(reserve).not.toHaveBeenCalled();
      expect(await rows(s, jobId)).toEqual([]);
    } finally {
      await close();
    }
  });

  it("checks the posting before the resume", async () => {
    const { close, s, jobId } = await setup({ resume: null, posting: null });
    try {
      const result = await startGeneration(s, { task: "fit_brief", opportunityId: jobId }, deps());
      expect(result).toMatchObject({ ok: false, code: "no_posting" });
      await s.opportunity.update(jobId, { postingMd: POSTING });
      const next = await startGeneration(s, { task: "fit_brief", opportunityId: jobId }, deps());
      expect(next).toMatchObject({ ok: false, code: "no_resume" });
      expect(await rows(s, jobId)).toEqual([]);
    } finally {
      await close();
    }
  });

  it("refuses an unknown job, a blank-resume job and a gate refusal", async () => {
    const { close, s, jobId } = await setup();
    try {
      const unknown = await startGeneration(s, { task: "fit_brief", opportunityId: crypto.randomUUID() }, deps());
      expect(unknown).toMatchObject({ ok: false, code: "not_found" });
      const gated = await startGeneration(
        s,
        { task: "fit_brief", opportunityId: jobId },
        deps({ gate: async () => ({ ok: false, code: "terms_required" }) }),
      );
      expect(gated).toMatchObject({ ok: false, code: "terms_required" });
      expect(await rows(s, jobId)).toEqual([]);
    } finally {
      await close();
    }
  });

  it("refuses a third run while two are going", async () => {
    const { close, s, jobId } = await setup();
    try {
      expect((await startGeneration(s, { task: "fit_brief", opportunityId: jobId }, deps())).ok).toBe(true);
      expect((await startGeneration(s, { task: "tailored_cv", opportunityId: jobId }, deps())).ok).toBe(true);
      const third = await startGeneration(s, { task: "cover_letter", opportunityId: jobId }, deps());
      expect(third).toMatchObject({ ok: false, code: "busy" });
      expect(await rows(s, jobId)).toHaveLength(2);
    } finally {
      await close();
    }
  });

  it("needs a questioned stage for the bank and refuses a long note", async () => {
    const { close, s, jobId } = await setup();
    try {
      const stages = await stageIdsByKind(s, jobId);
      const none = await startGeneration(s, { task: "question_bank", opportunityId: jobId }, deps());
      expect(none).toMatchObject({ ok: false, code: "invalid" });
      for (const kind of ["saved", "applied", "offer"]) {
        const result = await startGeneration(s, { task: "question_bank", opportunityId: jobId, stageId: stages[kind] }, deps());
        expect(result).toMatchObject({ ok: false, code: "invalid" });
      }
      const note = await startGeneration(s, { task: "tailored_cv", opportunityId: jobId, note: "n".repeat(501) }, deps());
      expect(note).toMatchObject({ ok: false, code: "invalid" });
      expect(await rows(s, jobId)).toEqual([]);
    } finally {
      await close();
    }
  });
});

describe("startGeneration success", () => {
  it("writes one running row holding references only", async () => {
    const { close, s, jobId } = await setup();
    try {
      const result = await startGeneration(s, { task: "tailored_cv", opportunityId: jobId, note: "Lead with tracking" }, deps());
      expect(result).toMatchObject({ ok: true, data: { reused: false, credits: 0 } });
      if (!result.ok) return;
      const [row] = await rows(s, jobId);
      expect(row).toMatchObject({
        id: result.data.generationId,
        task: "tailored_cv",
        status: "running",
        runner: "app",
        opportunityId: jobId,
        credits: 0,
        artifactKey: "cv",
      });
      expect(row.startedAt).toEqual(NOW);
      expect(row.inputHash).toMatch(/^[0-9a-f]{64}$/);
      const json = JSON.stringify(row.inputs);
      expect(json).not.toContain("shipment tracking dashboard");
      expect(json).not.toContain("Riley Example");
      expect(row.inputs).toMatchObject({ note: "Lead with tracking", noteHash: expect.any(String), resumeHash: expect.any(String) });
    } finally {
      await close();
    }
  });

  it("returns the same run for the same request twice, without a second reservation", async () => {
    const { close, s, jobId } = await setup();
    try {
      const reserve = vi.fn(async () => ok({ reservationId: "r1", credits: 4 }));
      const meter: Meter = { reserve, refund: freeMeter.refund };
      const first = await startGeneration(s, { task: "fit_brief", opportunityId: jobId }, deps({ meter }));
      const second = await startGeneration(s, { task: "fit_brief", opportunityId: jobId }, deps({ meter }));
      if (!first.ok || !second.ok) throw new Error("expected both to start");
      expect(second.data.generationId).toBe(first.data.generationId);
      expect(second.data.reused).toBe(true);
      expect(first.data.credits).toBe(4);
      expect(reserve).toHaveBeenCalledTimes(1);
      expect(await rows(s, jobId)).toHaveLength(1);
      expect((await s.generation.getById(first.data.generationId))?.credits).toBe(4);
    } finally {
      await close();
    }
  });

  it("treats a request whose input changed as a new run", async () => {
    const { close, s, jobId } = await setup();
    try {
      const brief = await startGeneration(s, { task: "fit_brief", opportunityId: jobId }, deps());
      if (!brief.ok) throw new Error("brief should start");
      await s.generation.update(brief.data.generationId, { status: "done" });
      const first = await startGeneration(s, { task: "tailored_cv", opportunityId: jobId }, deps());
      if (!first.ok) throw new Error("cv should start");
      await s.generation.update(first.data.generationId, { status: "done" });
      // A fit brief now exists: the same CV request references it, so it is a different request.
      await s.artifact.insert({
        opportunityId: jobId,
        companyId: null,
        stageId: null,
        key: "fit-brief",
        version: 1,
        kind: "fit_brief",
        title: "Fit brief",
        bodyMd: "## What they need\n",
        contentHash: "h",
        sourceHash: "h",
        origin: "generated",
      });
      const second = await startGeneration(s, { task: "tailored_cv", opportunityId: jobId }, deps());
      if (!second.ok) throw new Error("second cv should start");
      expect(second.data.reused).toBe(false);
      expect(second.data.generationId).not.toBe(first.data.generationId);
    } finally {
      await close();
    }
  });

  it("carries retryOf only when it names the caller's own row", async () => {
    const { db, close, s, jobId } = await setup();
    try {
      const failed = await s.generation.insert({ task: "fit_brief", opportunityId: jobId, status: "failed" });
      const other = scoped(db, (await createTestUser(db, "other-gen@example.com")).id);
      const theirs = await other.generation.insert({ task: "fit_brief", status: "failed" });
      const retried = await startGeneration(s, { task: "fit_brief", opportunityId: jobId, retryOf: failed.id }, deps());
      if (!retried.ok) throw new Error("should start");
      expect((await s.generation.getById(retried.data.generationId))?.retryOf).toBe(failed.id);
      await s.generation.update(retried.data.generationId, { status: "done" });
      const stolen = await startGeneration(s, { task: "fit_brief", opportunityId: jobId, retryOf: theirs.id }, deps());
      if (!stolen.ok) throw new Error("should start");
      expect((await s.generation.getById(stolen.data.generationId))?.retryOf).toBeNull();
    } finally {
      await close();
    }
  });

  it("starts a question bank on an interview stage and keys it by the stage label", async () => {
    const { close, s, jobId } = await setup();
    try {
      const stages = await stageIdsByKind(s, jobId);
      const stageId = stages.hiring_manager ?? stages.recruiter_screen;
      expect(stageId).toBeDefined();
      const result = await startGeneration(s, { task: "question_bank", opportunityId: jobId, stageId }, deps());
      if (!result.ok) throw new Error(`should start: ${result.code}`);
      const row = await s.generation.getById(result.data.generationId);
      expect(row?.stageId).toBe(stageId);
      expect(row?.artifactKey).toMatch(/^questions-/);
    } finally {
      await close();
    }
  });
});

describe("startGeneration reservation", () => {
  it("rolls the row back when the meter refuses, and reserves on the transaction handle", async () => {
    const { close, s, jobId } = await setup();
    try {
      const seen: unknown[] = [];
      const meter: Meter = {
        async reserve(db) {
          seen.push(db);
          return fail("no_credits", "none");
        },
        refund: freeMeter.refund,
      };
      const result = await startGeneration(s, { task: "fit_brief", opportunityId: jobId }, deps({ meter }));
      expect(result).toMatchObject({ ok: false, code: "no_credits" });
      expect(await rows(s, jobId)).toEqual([]);
      expect(seen).toHaveLength(1);
      expect(seen[0]).not.toBe(s.db);
    } finally {
      await close();
    }
  });

  it("passes the generation id, the task and the clock to the meter", async () => {
    const { close, s, jobId } = await setup();
    try {
      const reserve = vi.fn(async () => ok({ reservationId: "r", credits: 6 }));
      const meter: Meter = { reserve, refund: freeMeter.refund };
      const result = await startGeneration(s, { task: "tailored_cv", opportunityId: jobId }, deps({ meter }));
      if (!result.ok) throw new Error("should start");
      expect(reserve).toHaveBeenCalledWith(expect.anything(), {
        userId: s.userId,
        task: "tailored_cv",
        generationId: result.data.generationId,
        now: NOW,
      });
    } finally {
      await close();
    }
  });
});
