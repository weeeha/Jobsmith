import { describe, expect, it } from "vitest";
import { makeTestDb, createTestUser } from "../helpers/db";
import { scoped, type Scoped } from "@/lib/db/scoped";
import { createOpportunity } from "@/lib/pipeline/create";
import { markQuestion } from "@/lib/prep/marks";
import { questionKey } from "@/lib/prep/question-key";
import { saveMeSection } from "@/lib/profile/me";
import { loadMePage } from "@/lib/me/load";
import { EMPTY_ME } from "@/lib/me/doc";
import { expectOk } from "../helpers/result";

async function addJob(s: Scoped, companyName: string, roleTitle: string, postingText?: string) {
  return expectOk(await createOpportunity(s, { companyName, roleTitle, ...(postingText ? { postingText } : {}) }));
}

async function addQuestion(s: Scoped, opportunityId: string, section: string | null, text: string, key = "bank") {
  const artifact = await s.artifact.insert({
    opportunityId,
    companyId: null,
    stageId: null,
    key,
    version: 1,
    kind: "question_bank",
    title: key,
    bodyMd: "x",
    contentHash: `h-${opportunityId}-${key}`,
    sourceHash: `h-${opportunityId}-${key}`,
    origin: "pushed",
  });
  await s.prepQuestion.replaceForArtifactKey(opportunityId, key, [
    {
      opportunityId,
      artifactId: artifact.id,
      artifactVersion: 1,
      artifactKey: key,
      number: 1,
      position: 0,
      question: text,
      questionKey: questionKey(text),
      section,
    },
  ]);
  return questionKey(text);
}

describe("loadMePage", () => {
  it("returns empty blocks with no marks, no skills and no scored jobs", async () => {
    const { db, close } = await makeTestDb();
    try {
      const user = await createTestUser(db, "me-load-empty@example.com");
      const s = scoped(db, user.id);
      const page = await loadMePage(s);
      expect(page.me).toEqual(EMPTY_ME);
      expect(page.headline).toBeNull();
      expect(page.hasResume).toBe(false);
      expect(page.strengths).toEqual({
        prep: [],
        marked: 0,
        questions: 0,
        postings: { rows: [], none: [], jobs: 0 },
        fit: [],
      });
    } finally {
      await close();
    }
  });

  it("reads prep, postings and fit from the user's jobs only", async () => {
    const { db, close } = await makeTestDb();
    try {
      const owner = await createTestUser(db, "me-load-owner@example.com");
      const other = await createTestUser(db, "me-load-other@example.com");
      const s = scoped(db, owner.id);
      const o = scoped(db, other.id);
      await s.profile.upsert({ headline: "Design lead", resumeMd: "Lena Hartmann, designer" });
      expectOk(await saveMeSection(s, "skills", { skills: [{ name: "Tools", skills: ["Figma", "Axure"] }] }));

      const fern = await addJob(s, "Fernhill Health", "Product Designer", "We use Figma every day.");
      await addJob(s, "Quayside Bank", "Design Lead");
      const key = await addQuestion(s, fern.id, "Leadership", "Tell me about leading a team");
      await addQuestion(s, fern.id, null, "Why Fernhill?", "other");
      expectOk(await markQuestion(s, { scope: "job", opportunityId: fern.id, questionKey: key, level: "shaky", markedAt: new Date("2026-11-01T10:00:00Z"), drilled: false }));
      await s.opportunity.adoptFitIfNotDone(fern.id, {
        fitScore: 72,
        fit: { v: 1, score: 72, summary: "Good", pros: [], cons: ["No fintech"], modelId: "m", scoredAt: "2026-11-02T10:00:00.000Z" },
      });

      // Another user's job, posting, question and fit must not show up.
      const theirs = await addJob(o, "Atelier Norte", "Designer", "Figma and Axure everywhere.");
      await addQuestion(o, theirs.id, "Leadership", "Another question");
      await o.opportunity.adoptFitIfNotDone(theirs.id, {
        fitScore: 90,
        fit: { v: 1, score: 90, summary: "Great", pros: [], cons: [], modelId: "m", scoredAt: "2026-11-03T10:00:00.000Z" },
      });

      const page = await loadMePage(s);
      expect(page.headline).toBe("Design lead");
      expect(page.hasResume).toBe(true);
      expect(page.strengths.questions).toBe(2);
      expect(page.strengths.marked).toBe(1);
      expect(page.strengths.prep[0]).toMatchObject({ section: "Leadership", total: 1, shaky: 1 });
      expect(page.strengths.prep[0].drillHref).toBe(`/jobs/${fern.slug}/drill?section=Leadership`);
      expect(page.strengths.postings).toEqual({ rows: [{ skill: "Figma", count: 1 }], none: ["Axure"], jobs: 1 });
      expect(page.strengths.fit).toHaveLength(1);
      expect(page.strengths.fit[0]).toMatchObject({ slug: fern.slug, companyName: "Fernhill Health", score: 72, cons: ["No fintech"] });
    } finally {
      await close();
    }
  });
});
