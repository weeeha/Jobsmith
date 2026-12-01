import { describe, expect, it } from "vitest";
import { makeTestDb, createTestUser } from "../helpers/db";
import { seedOpportunity } from "../helpers/opportunity-fixture";
import { createFakeDriver } from "@/lib/ai/fake";
import { freeMeter } from "@/lib/credits/meter";
import { scoped } from "@/lib/db/scoped";
import { fromNoteOf, loadGenerations } from "@/lib/generate/status";
import { RUN_MESSAGES } from "@/lib/generate/messages";

const NOW = new Date("2026-11-22T10:00:00Z");
const deps = { ai: createFakeDriver(), meter: freeMeter, now: () => NOW, modelWrite: undefined, gate: async () => ({ ok: true as const }) };

describe("loadGenerations", () => {
  it("settles a 7-minute-old running row to failed with the stalled message before listing", async () => {
    const { db, close } = await makeTestDb();
    try {
      const s = scoped(db, (await createTestUser(db, "status@example.com")).id);
      const job = await seedOpportunity(s);
      await s.generation.insert({ task: "fit_brief", opportunityId: job.id, startedAt: new Date(NOW.getTime() - 7 * 60_000) });
      const [view] = await loadGenerations(s, job.id, deps, NOW);
      expect(view).toMatchObject({ status: "failed", errorCode: "gen_stalled", message: RUN_MESSAGES.gen_stalled });
    } finally {
      await close();
    }
  });

  it("lists the newest ten, with the document version and the fit brief note", async () => {
    const { db, close } = await makeTestDb();
    try {
      const s = scoped(db, (await createTestUser(db, "status2@example.com")).id);
      const job = await seedOpportunity(s);
      const doc = await s.artifact.insert({
        opportunityId: job.id, companyId: null, stageId: null, key: "cv", version: 1, kind: "cv", title: "CV",
        bodyMd: "# CV", contentHash: "h", sourceHash: "h", origin: "generated",
      });
      await s.generation.insert({
        task: "tailored_cv", opportunityId: job.id, status: "done", artifactId: doc.id, artifactKey: "cv",
        inputs: { artifacts: [{ key: "fit-brief", id: "x", version: 2 }] }, startedAt: new Date(NOW.getTime() - 60_000),
        warnings: [{ code: "cv_company_not_in_resume", detail: "Contoso Imaginary" }],
      });
      for (let n = 0; n < 11; n += 1) await s.generation.insert({ task: "fit_brief", opportunityId: job.id, status: "done", startedAt: new Date(NOW.getTime() - (n + 2) * 1000) });
      const views = await loadGenerations(s, job.id, deps, NOW);
      expect(views).toHaveLength(10);
      expect(views[0]).toMatchObject({ task: "fit_brief", fromNote: null });
      const cv = (await loadGenerations(s, job.id, deps, NOW)).find((v) => v.task === "tailored_cv");
      expect(cv).toBeUndefined();
    } finally {
      await close();
    }
  });

  it("reads the version and fit brief version of one run", async () => {
    const { db, close } = await makeTestDb();
    try {
      const s = scoped(db, (await createTestUser(db, "status3@example.com")).id);
      const job = await seedOpportunity(s);
      const doc = await s.artifact.insert({
        opportunityId: job.id, companyId: null, stageId: null, key: "cv", version: 3, kind: "cv", title: "CV",
        bodyMd: "# CV", contentHash: "h", sourceHash: "h", origin: "generated",
      });
      await s.generation.insert({
        task: "tailored_cv", opportunityId: job.id, status: "done", artifactId: doc.id, artifactKey: "cv", startedAt: new Date(NOW.getTime() - 60_000),
        inputs: { artifacts: [{ key: "fit-brief", id: "x", version: 2 }] },
        warnings: [{ code: "cv_company_not_in_resume", detail: "Contoso Imaginary" }],
      });
      const [view] = await loadGenerations(s, job.id, deps, NOW);
      expect(view).toMatchObject({ version: 3, fromNote: "Generated from fit brief version 2", artifactKey: "cv" });
      expect(view.warnings).toEqual([{ code: "cv_company_not_in_resume", detail: "Contoso Imaginary" }]);
    } finally {
      await close();
    }
  });

  it("fromNoteOf is null when no fit brief is referenced", () => {
    expect(fromNoteOf({ artifacts: [] })).toBeNull();
    expect(fromNoteOf(null)).toBeNull();
    expect(fromNoteOf({ artifacts: [{ key: "fit-brief", id: "a", version: 4 }] })).toBe("Generated from fit brief version 4");
  });
});
