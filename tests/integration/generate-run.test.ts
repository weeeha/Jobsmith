import { describe, expect, it, vi } from "vitest";
import { makeTestDb, createTestUser } from "../helpers/db";
import { seedProfile } from "../helpers/profile";
import { seedOpportunity, stageIdsByKind } from "../helpers/opportunity-fixture";
import { createFakeDriver } from "@/lib/ai/fake";
import { saveArtifactEdit } from "@/lib/artifacts/edit";
import { versionNotice } from "@/lib/artifacts/plan";
import { freeMeter, type Meter } from "@/lib/credits/meter";
import { scoped, type Scoped } from "@/lib/db/scoped";
import { runGeneration } from "@/lib/generate/run";
import { startGeneration, type GenerateDeps, type StartInput } from "@/lib/generate/start";
import { ok } from "@/lib/result";
import { northwindResume } from "../helpers/resume-fixtures";

const NOW = new Date("2026-11-22T10:00:00Z");
const POSTING = "Company: Northwind Traders\nRole: Product Designer\n\nOwn the shipment tracking dashboard end to end.";

function makeDeps(over: Partial<GenerateDeps> = {}): GenerateDeps & { driver: ReturnType<typeof createFakeDriver>; refund: ReturnType<typeof vi.fn> } {
  const driver = createFakeDriver();
  const refund = vi.fn(async () => ok({ refunded: 0 }));
  const meter: Meter = { reserve: freeMeter.reserve, refund: refund as Meter["refund"] };
  return { ai: driver, meter, now: () => NOW, modelWrite: "fake-writer", gate: async () => ({ ok: true }), ...over, driver, refund } as never;
}

async function setup(posting = POSTING) {
  const { db, close } = await makeTestDb();
  const user = await createTestUser(db, `run-${Math.random().toString(36).slice(2)}@example.com`);
  const s = scoped(db, user.id);
  await seedProfile(s, { resumeMd: northwindResume() });
  const job = await seedOpportunity(s, { companyName: "Northwind Traders", roleTitle: "Product Designer" });
  await s.opportunity.update(job.id, { postingMd: posting, postingCapturedAt: new Date("2026-11-01T00:00:00Z") });
  return { db, close, s, jobId: job.id };
}

async function start(s: Scoped, deps: GenerateDeps, input: StartInput): Promise<string> {
  const result = await startGeneration(s, input, deps);
  if (!result.ok) throw new Error(`start failed: ${result.code}`);
  return result.data.generationId;
}

async function runCv(s: Scoped, jobId: string, deps: GenerateDeps, note?: string) {
  const id = await start(s, deps, { task: "tailored_cv", opportunityId: jobId, note });
  await runGeneration(s, id, deps);
  return id;
}

describe("runGeneration success", () => {
  it("writes the CV, one artifact_generated event and no artifact_pushed event", async () => {
    const { close, s, jobId } = await setup();
    try {
      const deps = makeDeps();
      const id = await runCv(s, jobId, deps);
      const row = await s.generation.getById(id);
      expect(row).toMatchObject({ status: "done", artifactKey: "cv", modelId: "fake-writer", errorCode: null });
      expect(row?.artifactId).toBeTruthy();
      expect(row?.ms).not.toBeNull();
      expect(row?.finishedAt).toEqual(NOW);
      const doc = await s.artifact.getLatest({ opportunityId: jobId }, "cv");
      expect(doc).toMatchObject({ origin: "generated", version: 1, kind: "cv" });
      expect(doc?.id).toBe(row?.artifactId);
      const kinds = (await s.event.listForOpportunity(jobId)).map((e) => e.kind);
      expect(kinds.filter((k) => k === "artifact_generated")).toHaveLength(1);
      expect(kinds).not.toContain("artifact_pushed");
      const event = (await s.event.listForOpportunity(jobId)).find((e) => e.kind === "artifact_generated");
      expect(event?.body).toBe("Generated CV, version 1.");
      expect(deps.refund).not.toHaveBeenCalled();
    } finally {
      await close();
    }
  });

  it("sends the task's prompt, limits, user and write model to the driver", async () => {
    const { close, s, jobId } = await setup();
    try {
      const deps = makeDeps();
      await runCv(s, jobId, deps, "Lead with tracking");
      const call = deps.driver.writeCalls[0];
      expect(call).toMatchObject({ task: "tailored_cv", maxOutputTokens: 4000, timeoutMs: 150_000, userId: s.userId, model: "fake-writer" });
      expect(call.prompt).toContain("<resume>");
      expect(call.prompt).toContain("Own the shipment tracking dashboard");
      expect(call.prompt).toContain("<note>\nLead with tracking\n</note>");
    } finally {
      await close();
    }
  });

  it("builds the prompt from the rows as they are at run time", async () => {
    const { close, s, jobId } = await setup();
    try {
      const deps = makeDeps();
      const id = await start(s, deps, { task: "tailored_cv", opportunityId: jobId });
      await s.profile.upsert({ resumeMd: `${northwindResume()}\nA line added after the start.` });
      await runGeneration(s, id, deps);
      expect(deps.driver.writeCalls[0].prompt).toContain("A line added after the start.");
    } finally {
      await close();
    }
  });

  it("adds a version after a hand edit and keeps the edit", async () => {
    const { close, s, jobId } = await setup();
    try {
      const deps = makeDeps();
      await runCv(s, jobId, deps);
      const edited = await saveArtifactEdit(s, jobId, { scope: "opportunity", key: "cv" }, "# CV\nMy own edit", 1, NOW);
      expect(edited.ok).toBe(true);
      // A different resume line changes the fake CV's first role, so the body differs.
      await s.profile.upsert({ resumeMd: northwindResume().replace("Senior Product Designer, Northwind Traders", "Lead Designer, Lumen Freight") });
      await runCv(s, jobId, deps);
      const versions = await s.artifact.listVersions({ opportunityId: jobId }, "cv");
      expect(versions.map((v) => v.version).sort()).toEqual([1, 2]);
      expect((await s.artifact.getVersion({ opportunityId: jobId }, "cv", 1))?.bodyMd).toBe("# CV\nMy own edit");
      expect(versionNotice(versions, 2)).toBe("Generated after you edited version 1.");
    } finally {
      await close();
    }
  });

  it("marks an identical second run unchanged, with the existing version and no event", async () => {
    const { close, s, jobId } = await setup();
    try {
      const deps = makeDeps();
      const first = await runCv(s, jobId, deps);
      const firstRow = await s.generation.getById(first);
      const eventsBefore = (await s.event.listForOpportunity(jobId)).length;
      const info = vi.spyOn(console, "info").mockImplementation(() => {});
      const second = await runCv(s, jobId, deps, "A note, so this is a new request");
      const secondRow = await s.generation.getById(second);
      expect(secondRow).toMatchObject({ status: "done", artifactId: firstRow?.artifactId });
      expect((await s.event.listForOpportunity(jobId)).length).toBe(eventsBefore);
      expect(await s.artifact.listVersions({ opportunityId: jobId }, "cv")).toHaveLength(1);
      expect(info.mock.calls.some((c) => String(c[1]).includes('"outcome":"unchanged"'))).toBe(true);
      info.mockRestore();
    } finally {
      await close();
    }
  });

  it("stores a CV warning and still writes it", async () => {
    const { close, s, jobId } = await setup(`${POSTING}\nFake cv: invented`);
    try {
      const deps = makeDeps();
      const id = await runCv(s, jobId, deps);
      const row = await s.generation.getById(id);
      expect(row?.status).toBe("done");
      expect(row?.warnings).toEqual([{ code: "cv_company_not_in_resume", detail: "Contoso Imaginary" }]);
      expect(await s.artifact.getLatest({ opportunityId: jobId }, "cv")).not.toBeNull();
    } finally {
      await close();
    }
  });

  it("stores a long-letter warning and still writes the letter", async () => {
    const { close, s, jobId } = await setup(`${POSTING}\nFake letter: long`);
    try {
      const deps = makeDeps();
      const id = await start(s, deps, { task: "cover_letter", opportunityId: jobId });
      await runGeneration(s, id, deps);
      const row = await s.generation.getById(id);
      expect(row?.status).toBe("done");
      expect((row?.warnings as { code: string }[]).map((w) => w.code)).toEqual(["letter_too_long"]);
      expect((await s.event.listForOpportunity(jobId)).find((e) => e.kind === "artifact_generated")?.body).toBe("Generated cover letter, version 1.");
    } finally {
      await close();
    }
  });

  it("writes the question bank on its stage", async () => {
    const { close, s, jobId } = await setup(`${POSTING}\nQuestions: 12`);
    try {
      const deps = makeDeps();
      const stages = await stageIdsByKind(s, jobId);
      const stageId = stages.hiring_manager ?? stages.recruiter_screen;
      const id = await start(s, deps, { task: "question_bank", opportunityId: jobId, stageId });
      await runGeneration(s, id, deps);
      const row = await s.generation.getById(id);
      expect(row).toMatchObject({ status: "done", stageId });
      const doc = await s.artifact.getLatest({ opportunityId: jobId }, row!.artifactKey!);
      expect(doc).toMatchObject({ kind: "question_bank", stageId, origin: "generated" });
      expect(row?.artifactKey).toMatch(/^questions-/);
      const questions = await s.prepQuestion.listForJob(jobId);
      expect(questions.length).toBeGreaterThan(0);
    } finally {
      await close();
    }
  });
});

describe("runGeneration failures", () => {
  const cases: [string, string, string][] = [
    ["a timeout", "Fake fail: ai_timeout", "ai_timeout"],
    ["a cut-off reply", "Fake fail: ai_truncated", "ai_truncated"],
    ["a bad reply", "Fake fail: ai_bad_output", "ai_bad_output"],
    ["a provider error", "Fake fail: ai_error", "ai_error"],
  ];
  for (const [name, line, code] of cases) {
    it(`fails with ${name}, writes nothing and refunds once`, async () => {
      const { close, s, jobId } = await setup(`${POSTING}\n${line}`);
      try {
        const deps = makeDeps();
        const id = await runCv(s, jobId, deps);
        expect(await s.generation.getById(id)).toMatchObject({ status: "failed", errorCode: code, artifactId: null });
        expect(await s.artifact.getLatest({ opportunityId: jobId }, "cv")).toBeNull();
        expect(deps.refund).toHaveBeenCalledTimes(1);
        expect(deps.refund).toHaveBeenCalledWith(expect.anything(), { userId: s.userId, ref: { generationId: id }, now: NOW });
        expect((await s.event.listForOpportunity(jobId)).map((e) => e.kind)).not.toContain("artifact_generated");
      } finally {
        await close();
      }
    });
  }

  it("fails a fit brief missing a heading with ai_bad_output", async () => {
    const { close, s, jobId } = await setup();
    try {
      const driver = createFakeDriver(undefined, { fit_brief: () => "## What they need\n\n- x\n" });
      const deps = makeDeps({ ai: driver });
      const id = await start(s, deps, { task: "fit_brief", opportunityId: jobId });
      await runGeneration(s, id, deps);
      expect(await s.generation.getById(id)).toMatchObject({ status: "failed", errorCode: "ai_bad_output" });
      expect(deps.refund).toHaveBeenCalledTimes(1);
    } finally {
      await close();
    }
  });

  it("fails a question bank with no questions as gen_no_questions", async () => {
    const { close, s, jobId } = await setup(`${POSTING}\nFake bank: none`);
    try {
      const deps = makeDeps();
      const stages = await stageIdsByKind(s, jobId);
      const id = await start(s, deps, { task: "question_bank", opportunityId: jobId, stageId: stages.hiring_manager ?? stages.recruiter_screen });
      await runGeneration(s, id, deps);
      expect(await s.generation.getById(id)).toMatchObject({ status: "failed", errorCode: "gen_no_questions" });
      expect(deps.refund).toHaveBeenCalledTimes(1);
    } finally {
      await close();
    }
  });

  it("never throws when the driver throws, and refunds", async () => {
    const { close, s, jobId } = await setup();
    try {
      const driver = createFakeDriver();
      driver.writeMarkdown = async () => {
        throw new Error("SECRET-RESUME-TEXT");
      };
      const deps = makeDeps({ ai: driver });
      const error = vi.spyOn(console, "error").mockImplementation(() => {});
      const id = await start(s, deps, { task: "tailored_cv", opportunityId: jobId });
      await expect(runGeneration(s, id, deps)).resolves.toBeUndefined();
      expect(await s.generation.getById(id)).toMatchObject({ status: "failed", errorCode: "ai_error" });
      expect(deps.refund).toHaveBeenCalledTimes(1);
      expect(JSON.stringify(error.mock.calls)).not.toContain("SECRET-RESUME-TEXT");
      error.mockRestore();
    } finally {
      await close();
    }
  });

  it("fails and refunds, not leaves running, when the write transaction fails, and keeps no document", async () => {
    const { close, s, jobId } = await setup();
    try {
      const deps = makeDeps();
      const id = await start(s, deps, { task: "tailored_cv", opportunityId: jobId });
      const broken: Scoped = {
        ...s,
        transaction: (fn) =>
          s.transaction((tx) =>
            fn({
              ...tx,
              event: {
                ...tx.event,
                insert: async (values) => {
                  if (values.kind === "artifact_generated") throw new Error("boom");
                  return tx.event.insert(values);
                },
              },
            }),
          ),
      };
      const error = vi.spyOn(console, "error").mockImplementation(() => {});
      await runGeneration(broken, id, deps);
      expect(await s.generation.getById(id)).toMatchObject({ status: "failed", errorCode: "ai_error" });
      expect(await s.artifact.getLatest({ opportunityId: jobId }, "cv")).toBeNull();
      expect(deps.refund).toHaveBeenCalledTimes(1);
      error.mockRestore();
    } finally {
      await close();
    }
  });

  it("does nothing for a run that is not running", async () => {
    const { close, s, jobId } = await setup();
    try {
      const deps = makeDeps();
      const id = await runCv(s, jobId, deps);
      const calls = deps.driver.writeCalls.length;
      await runGeneration(s, id, deps);
      expect(deps.driver.writeCalls).toHaveLength(calls);
    } finally {
      await close();
    }
  });
});
