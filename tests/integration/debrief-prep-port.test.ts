import { describe, expect, it } from "vitest";
import { makeTestDb, createTestUser } from "../helpers/db";
import { scoped, type Scoped } from "@/lib/db/scoped";
import { createOpportunity } from "@/lib/pipeline/create";
import { questionKey } from "@/lib/prep/question-key";
import {
  appendLibraryItem,
  createLibraryItem,
  currentMarks,
  listBankQuestions,
  listLibraryItems,
  setJobMark,
} from "@/lib/debrief/prep-port";
import { expectFail, expectOk } from "../helpers/result";

const NOW = new Date("2026-12-01T12:00:00Z");

async function setup() {
  const { db, close } = await makeTestDb();
  const user = await createTestUser(db, "port@example.com");
  const s = scoped(db, user.id);
  const created = expectOk(await createOpportunity(s, { companyName: "Northwind Traders", roleTitle: "Designer" }));
  const [stage] = await s.stage.listForOpportunity(created.id);
  return { s, close, opportunityId: created.id, stageId: stage!.id };
}

async function pushBank(
  s: Scoped,
  opportunityId: string,
  key: string,
  version: number,
  title: string,
  stageId: string | null,
  questions: { text: string; unfilled?: boolean; hasAnswer?: boolean; section?: string }[],
) {
  const artifact = await s.artifact.insert({
    opportunityId, companyId: null, stageId, key, version, kind: "question_bank", title, bodyMd: "x",
    contentHash: `h-${key}-${version}`, sourceHash: `h-${key}-${version}`, origin: "pushed",
  });
  await s.prepQuestion.replaceForArtifactKey(
    opportunityId,
    key,
    questions.map((q, i) => ({
      opportunityId, artifactId: artifact.id, artifactVersion: version, artifactKey: key, number: i + 1, position: i,
      question: q.text, questionKey: questionKey(q.text), unfilled: q.unfilled ?? false, hasAnswer: q.hasAnswer ?? false,
      section: q.section ?? null,
    })),
  );
}

describe("debrief prep port", () => {
  it("listBankQuestions reads rows of each bank's latest version with number, title, stage and unfilled", async () => {
    const { s, close, opportunityId, stageId } = await setup();
    await pushBank(s, opportunityId, "bank-a", 1, "Old title", null, [{ text: "Old question" }]);
    await pushBank(s, opportunityId, "bank-a", 2, "Screen bank", stageId, [
      { text: "Tell me about yourself", hasAnswer: true, section: "Warm up" },
      { text: "Why this company", unfilled: true },
    ]);
    await pushBank(s, opportunityId, "bank-b", 1, "Other bank", null, [{ text: "Walk me through a project" }]);
    const list = await listBankQuestions(s, opportunityId);
    expect(list.map((q) => q.text)).toEqual(["Tell me about yourself", "Why this company", "Walk me through a project"]);
    expect(list[0]).toEqual({
      questionKey: questionKey("Tell me about yourself"), text: "Tell me about yourself", number: 1, section: "Warm up",
      artifactKey: "bank-a", bankTitle: "Screen bank", stageId, unfilled: false, hasAnswer: true,
    });
    expect(list[1]!.unfilled).toBe(true);
    expect(list[2]).toMatchObject({ bankTitle: "Other bank", stageId: null, number: 1 });
    await close();
  });

  it("setJobMark writes level, leaves drill_count 0, and writes nothing for an equal level", async () => {
    const { s, close, opportunityId } = await setup();
    await pushBank(s, opportunityId, "bank-a", 1, "Bank", null, [{ text: "Tell me about yourself" }]);
    const key = questionKey("Tell me about yourself");
    expect(expectOk(await setJobMark(s, { opportunityId, questionKey: key, level: "shaky", markedAt: NOW }))).toEqual({ changed: true });
    const [mark] = await s.prepMark.listForJob(opportunityId);
    expect(mark).toMatchObject({ level: "shaky", drillCount: 0 });
    const later = new Date(NOW.getTime() + 60_000);
    expect(expectOk(await setJobMark(s, { opportunityId, questionKey: key, level: "shaky", markedAt: later }))).toEqual({ changed: false });
    const [after] = await s.prepMark.listForJob(opportunityId);
    expect(after!.markedAt.getTime()).toBe(NOW.getTime());
    expect(expectOk(await setJobMark(s, { opportunityId, questionKey: key, level: "solid", markedAt: later }))).toEqual({ changed: true });
    expect((await s.prepMark.listForJob(opportunityId))[0]!.level).toBe("solid");
    await close();
  });

  it("setJobMark on a key not in the job returns not_found", async () => {
    const { s, close, opportunityId } = await setup();
    expectFail(await setJobMark(s, { opportunityId, questionKey: "0123456789abcdef", level: "okay", markedAt: NOW }), "not_found");
    expect(await s.prepMark.listForJob(opportunityId)).toEqual([]);
    await close();
  });

  it("currentMarks returns only marked keys", async () => {
    const { s, close, opportunityId } = await setup();
    await pushBank(s, opportunityId, "bank-a", 1, "Bank", null, [{ text: "Tell me about yourself" }, { text: "Why this company" }]);
    const a = questionKey("Tell me about yourself");
    const b = questionKey("Why this company");
    await setJobMark(s, { opportunityId, questionKey: a, level: "okay", markedAt: NOW });
    expect([...(await currentMarks(s, opportunityId, [a, b]))]).toEqual([[a, "okay"]]);
    await close();
  });

  it("createLibraryItem then appendLibraryItem adds the block after a blank line and keeps the source job", async () => {
    const { s, close, opportunityId } = await setup();
    const key = questionKey("Tell me about yourself");
    const made = expectOk(await createLibraryItem(s, { kind: "answer", title: "About me", bodyMd: "First.", tags: ["intro"], questionKey: key, opportunityId, artifactId: null }));
    expectOk(await appendLibraryItem(s, { itemId: made.id, blockMd: "Second." }));
    const row = await s.libraryItem.getById(made.id);
    expect(row).toMatchObject({ bodyMd: "First.\n\nSecond.", sourceOpportunityId: opportunityId, questionKey: key, title: "About me", tags: ["intro"] });
    expect(await listLibraryItems(s)).toEqual([{ id: made.id, kind: "answer", title: "About me", questionKey: key }]);
    await close();
  });

  it("createLibraryItem for a question already saved from the job returns the existing item", async () => {
    const { s, close, opportunityId } = await setup();
    const key = questionKey("Tell me about yourself");
    const input = { kind: "answer" as const, title: "About me", bodyMd: "First.", tags: [], questionKey: key, opportunityId, artifactId: null };
    const first = expectOk(await createLibraryItem(s, input));
    const second = expectOk(await createLibraryItem(s, { ...input, bodyMd: "Other." }));
    expect(second.id).toBe(first.id);
    expect(await s.libraryItem.list({ includeArchived: true })).toHaveLength(1);
    await close();
  });

  it("appendLibraryItem on a missing item returns not_found", async () => {
    const { s, close } = await setup();
    expectFail(await appendLibraryItem(s, { itemId: "00000000-0000-4000-8000-000000000000", blockMd: "x" }), "not_found");
    await close();
  });
});
