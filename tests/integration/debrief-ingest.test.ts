import { afterEach, beforeEach, describe, expect, it, vi, type MockInstance } from "vitest";
import { makeTestDb, createTestUser } from "../helpers/db";
import { seedProfile } from "../helpers/profile";
import { scoped, type Scoped } from "@/lib/db/scoped";
import { createOpportunity } from "@/lib/pipeline/create";
import { upsertArtifacts } from "@/lib/artifacts/upsert";
import { writeManualVersion } from "@/lib/artifacts/manual";
import { questionKey } from "@/lib/prep/question-key";
import * as ingest from "@/lib/debrief/ingest";
import { fingerprintOf, targetOf } from "@/lib/debrief/fingerprint";
import * as port from "@/lib/debrief/prep-port";
import { askedPayloadSchema, libraryPayloadSchema, followUpPayloadSchema, pipelinePayloadSchema, outcomePayloadSchema } from "@/lib/debrief/payload";
import { expectOk } from "../helpers/result";

const SENTINEL = "ZEBRA_SENTINEL";
const RECRUITER_AT = new Date("2026-11-03T15:00:00Z");
const MANAGER_AT = new Date("2026-11-10T15:00:00Z");

const GRAMMAR = `# Debrief: Recruiter screen

**Rating:** 4/5

## Asked

- "How do you decide what not to build?"
  - **Went:** held
  - **Why:** They built on it, saying "that is how we think about it too".
- "Why this company?"
  - **Went:** held
  - **Said:** Northwind ships physical goods and I like that.
- "What is your favourite bridge to cross in winter?"
  - **Went:** missed
  - **Said:** I blanked.
  - **Spine:** Say what I would check first.

## Landed

- **Retail rebuild:** We cut scope by a third and shipped on time.

## Did not land

- Rambled on the pricing question.

## Follow-ups

- Send the case study (due 2026-11-10)

## Next steps

**Next:** next round
`;

const TRANSCRIPT = "\n## Transcript\n\nInterviewer: How do you decide what not to build?\nMe: I start with the cost of being wrong. That is how we think about it too, they said.\n";

type Ctx = Awaited<ReturnType<typeof setup>>;

async function setup(email: string) {
  const { db, close } = await makeTestDb();
  const user = await createTestUser(db, email);
  const s = scoped(db, user.id);
  await seedProfile(s, { timezone: "UTC" });
  const created = expectOk(await createOpportunity(s, { companyName: "Northwind Traders", roleTitle: "Designer" }));
  const stages = await s.stage.listForOpportunity(created.id);
  const recruiter = stages.find((st) => st.kind === "recruiter_screen")!;
  const manager = stages.find((st) => st.kind === "hiring_manager")!;
  await s.stage.update(recruiter.id, { status: "scheduled", scheduledAt: RECRUITER_AT });
  await s.stage.update(manager.id, { status: "scheduled", scheduledAt: MANAGER_AT });
  await addBank(s, created.id, "screen-bank", "Screen bank", recruiter.id, [
    { text: "How do you decide what not to build?" },
    { text: "Tell me about yourself" },
    { text: "Why this company?", unfilled: true },
  ]);
  await addBank(s, created.id, "manager-bank", "Manager bank", manager.id, [{ text: "Walk me through a project you led" }]);
  return { s, close, opportunityId: created.id, recruiter, manager, stages };
}

async function addBank(
  s: Scoped,
  opportunityId: string,
  key: string,
  title: string,
  stageId: string | null,
  questions: { text: string; unfilled?: boolean }[],
) {
  const artifact = await s.artifact.insert({
    opportunityId, companyId: null, stageId, key, version: 1, kind: "question_bank", title, bodyMd: "x",
    contentHash: `h-${key}`, sourceHash: `h-${key}`, origin: "pushed",
  });
  await s.prepQuestion.replaceForArtifactKey(
    opportunityId,
    key,
    questions.map((q, i) => ({
      opportunityId, artifactId: artifact.id, artifactVersion: 1, artifactKey: key, number: i + 1, position: i,
      question: q.text, questionKey: questionKey(q.text), unfilled: q.unfilled ?? false, hasAnswer: false, section: null,
    })),
  );
}

let tick = 0;
const push = (c: Ctx, bodyMd: string, over: { key?: string; stageId?: string | null } = {}) => {
  tick += 1;
  const stageId = over.stageId === undefined ? c.recruiter.id : over.stageId;
  return upsertArtifacts(
    c.s,
    c.opportunityId,
    [{ key: over.key ?? "debrief-recruiter-screen", kind: "debrief", title: "Debrief", scope: "opportunity", stage: stageId ? { id: stageId } : null, bodyMd }],
    { origin: "pushed", now: new Date(Date.UTC(2026, 10, 2, 0, tick)) },
  );
};
const form = (c: Ctx, bodyMd: string, over: { key?: string; stageId?: string | null } = {}) =>
  c.s.transaction((tx) =>
    writeManualVersion(tx, c.opportunityId, { key: over.key ?? "debrief-recruiter-screen", kind: "debrief", title: "Debrief", stageId: over.stageId === undefined ? c.recruiter.id : over.stageId, bodyMd, via: "form" }, new Date("2026-11-20T00:00:00Z")),
  );

type Result = Awaited<ReturnType<typeof ingest.ingestDebrief>>;
const lastResult = async (spy: { mock: { results: { value: unknown }[] } }) => (await spy.mock.results.at(-1)!.value) as Result;
const watch = () => vi.spyOn(ingest, "ingestDebrief");
const suggestionsOf = async (c: Ctx, debriefId: string) => c.s.debriefSuggestion.listForDebriefs([debriefId]);
const latestDebrief = async (c: Ctx, key = "debrief-recruiter-screen") => {
  const rows = await c.s.debrief.listForDocument(c.opportunityId, key);
  return rows[rows.length - 1]!;
};

// Every ingest writes one info line; tests that care read this spy.
let infoSpy: MockInstance<typeof console.info>;
beforeEach(() => {
  infoSpy = vi.spyOn(console, "info").mockImplementation(() => {});
});
afterEach(() => {
  vi.restoreAllMocks();
});

describe("ingestDebrief", () => {
  it("creates a debrief row and suggestions in group order for a grammar debrief from a push", async () => {
    const c = await setup("ing1@example.com");
    try {
      const spy = watch();
      expectOk(await push(c, GRAMMAR));
      const result = await lastResult(spy);
      const debrief = await latestDebrief(c);
      expect(result).toMatchObject({ debriefId: debrief.id, created: 8, dropped: 0, superseded: 0 });
      expect(debrief).toMatchObject({ analyzer: "parser", rating: 4, input: "push", status: "ready", stageId: c.recruiter.id });
      expect(debrief.occurredAt.toISOString()).toBe(RECRUITER_AT.toISOString());
      const rows = await suggestionsOf(c, debrief.id);
      expect(rows.map((r) => r.kind)).toEqual(["asked", "asked", "asked", "library", "library", "follow_up", "outcome", "pipeline"]);
      expect(rows.map((r) => r.position)).toEqual([0, 1, 2, 3, 4, 5, 6, 7]);
      expect(new Set(rows.map((r) => r.analyzer))).toEqual(new Set(["parser"]));
      expect(new Set(rows.map((r) => r.status))).toEqual(new Set(["pending"]));
      expect(rows[0].fingerprint).toMatch(/^[0-9a-f]{16}$/);
      // Each stored payload passes its own schema.
      expect(rows.every((r) => r.payload !== null)).toBe(true);
      askedPayloadSchema.parse(rows[0].payload);
      libraryPayloadSchema.parse(rows[3].payload);
      followUpPayloadSchema.parse(rows[5].payload);
      outcomePayloadSchema.parse(rows[6].payload);
      pipelinePayloadSchema.parse(rows[7].payload);
      expect(rows[6].payload).toMatchObject({ rating: 4 });
      expect((rows[6].payload as { summaryMd: string }).summaryMd).toContain("Rambled on the pricing question.");
    } finally {
      await c.close();
    }
  });

  it("form suggestions start accepted with decided_at; parser suggestions start pending", async () => {
    const c = await setup("ing2@example.com");
    try {
      expectOk(await push(c, GRAMMAR));
      expectOk(await form(c, GRAMMAR, { key: "debrief-hiring-manager", stageId: c.manager.id }));
      const parser = await suggestionsOf(c, (await latestDebrief(c)).id);
      const formRows = await suggestionsOf(c, (await latestDebrief(c, "debrief-hiring-manager")).id);
      expect(formRows.length).toBeGreaterThan(0);
      expect(formRows.every((r) => r.analyzer === "form" && r.status === "accepted" && r.decidedAt !== null)).toBe(true);
      expect(parser.every((r) => r.analyzer === "parser" && r.status === "pending" && r.decidedAt === null)).toBe(true);
      expect((await latestDebrief(c, "debrief-hiring-manager")).input).toBe("form");
    } finally {
      await c.close();
    }
  });

  it("a held ask matched at 1.0 proposes okay for an unmarked question and carries match.number", async () => {
    const c = await setup("ing3@example.com");
    try {
      expectOk(await push(c, GRAMMAR));
      const [first] = await suggestionsOf(c, (await latestDebrief(c)).id);
      expect(askedPayloadSchema.parse(first.payload)).toMatchObject({
        outcome: "held",
        markTo: "okay",
        newQuestion: null,
        match: { questionKey: questionKey("How do you decide what not to build?"), artifactKey: "screen-bank", number: 1, similarity: 1 },
      });
      expect(first.questionKey).toBe(questionKey("How do you decide what not to build?"));
    } finally {
      await c.close();
    }
  });

  it("a held ask raises a marked question one step", async () => {
    const c = await setup("ing3b@example.com");
    try {
      expectOk(await port.setJobMark(c.s, { opportunityId: c.opportunityId, questionKey: questionKey("How do you decide what not to build?"), level: "okay", markedAt: new Date("2026-10-01T00:00:00Z") }));
      expectOk(await push(c, GRAMMAR));
      const [first] = await suggestionsOf(c, (await latestDebrief(c)).id);
      expect(first.payload).toMatchObject({ markTo: "solid" });
    } finally {
      await c.close();
    }
  });

  it("an unmatched ask gets newQuestion with the chosen bank key and Said as the say, and no mark", async () => {
    const c = await setup("ing4@example.com");
    try {
      expectOk(await push(c, GRAMMAR));
      const rows = await suggestionsOf(c, (await latestDebrief(c)).id);
      const payload = askedPayloadSchema.parse(rows[2].payload);
      expect(payload.match).toBeNull();
      // Prep's marks writer rejects a key that is not in a bank.
      expect(payload.markTo).toBeNull();
      expect(payload.outcome).toBe("missed");
      expect(payload.newQuestion).toEqual({
        question: "What is your favourite bridge to cross in winter?",
        spine: "Say what I would check first.",
        say: "I blanked.",
        // The bank on the next interview stage after the debriefed one.
        bankKey: "manager-bank",
      });
      expect(rows[2].questionKey).toBe(questionKey("What is your favourite bridge to cross in winter?"));
    } finally {
      await c.close();
    }
  });

  it("an unmatched ask names the debriefed stage's bank, then the newest bank, then a new document", async () => {
    const c = await setup("ing4b@example.com");
    try {
      const body = `## Asked\n\n- "Where do you see the team in two years?"\n  - **Went:** held\n`;
      // No later bank on the next stage: the debriefed stage's own bank wins.
      expectOk(await push(c, body, { stageId: c.manager.id, key: "debrief-hiring-manager" }));
      const first = await suggestionsOf(c, (await latestDebrief(c, "debrief-hiring-manager")).id);
      expect(first[0].payload).toMatchObject({ newQuestion: { bankKey: "manager-bank" } });

      // A stage with no bank and no later bank: the newest bank on the job.
      const other = c.stages.find((st) => st.kind === "portfolio_case")!;
      await c.s.stage.update(other.id, { status: "skipped" });
      const panel = c.stages.find((st) => st.kind === "panel_final")!;
      expectOk(await push(c, body.replace("two years", "five years"), { stageId: panel.id, key: "debrief-panel" }));
      const second = await suggestionsOf(c, (await latestDebrief(c, "debrief-panel")).id);
      expect(second[0].payload).toMatchObject({ newQuestion: { bankKey: expect.stringMatching(/-bank$/) } });

      // No bank at all: the shared asked-questions document.
      const bare = await setup("ing4c@example.com");
      try {
        for (const key of ["screen-bank", "manager-bank"]) await bare.s.artifact.deleteVersions({ opportunityId: bare.opportunityId }, key);
        expectOk(await push(bare, body.replace("two years", "ten years"), { key: "debrief-bare" }));
        const rows = await suggestionsOf(bare, (await latestDebrief(bare, "debrief-bare")).id);
        expect(rows[0].payload).toMatchObject({ newQuestion: { bankKey: "asked-questions" } });
      } finally {
        await bare.close();
      }
    } finally {
      await c.close();
    }
  });

  it("a held ask on an unfilled bank question with Said proposes a library answer for that question_key", async () => {
    const c = await setup("ing5@example.com");
    try {
      expectOk(await push(c, GRAMMAR));
      const rows = await suggestionsOf(c, (await latestDebrief(c)).id);
      const answer = rows.find((r) => r.kind === "library" && r.questionKey !== null)!;
      expect(answer.questionKey).toBe(questionKey("Why this company?"));
      expect(libraryPayloadSchema.parse(answer.payload)).toMatchObject({
        mode: "create", kind: "answer", title: "Why this company?", bodyMd: "Northwind ships physical goods and I like that.", questionKey: questionKey("Why this company?"),
      });
    } finally {
      await c.close();
    }
  });

  it("Landed with a bold title proposes a library story; a title matching an item at 0.6 proposes append", async () => {
    const c = await setup("ing6@example.com");
    try {
      expectOk(await push(c, GRAMMAR));
      const created = (await suggestionsOf(c, (await latestDebrief(c)).id)).filter((r) => r.kind === "library");
      const story = created.find((r) => (r.payload as { kind: string }).kind === "story")!;
      expect(story.payload).toMatchObject({ mode: "create", itemId: null, title: "Retail rebuild", bodyMd: "We cut scope by a third and shipped on time." });

      const item = await c.s.libraryItem.insert({ kind: "story", title: "The retail rebuild story", bodyMd: "Old body.", tags: [] });
      expectOk(await push(c, GRAMMAR.replace("Rating:** 4/5", "Rating:** 3/5")));
      const appended = (await suggestionsOf(c, (await latestDebrief(c)).id)).find((r) => r.kind === "library" && (r.payload as { title: string }).title === "Retail rebuild")!;
      expect(appended.payload).toMatchObject({ mode: "append", itemId: item.id });
    } finally {
      await c.close();
    }
  });

  it("Waiting becomes a follow-up 'Follow up on Recruiter screen' dated followUpDays after the interview", async () => {
    const c = await setup("ing7@example.com");
    try {
      expectOk(await push(c, "## Asked\n\n- \"Tell me about yourself\"\n  - **Went:** held\n\n## Next steps\n\n**Next:** waiting\n"));
      const rows = await suggestionsOf(c, (await latestDebrief(c)).id);
      const followUp = rows.find((r) => r.kind === "follow_up")!;
      expect(followUp.payload).toMatchObject({ text: `Follow up on ${c.recruiter.label}`, dueOn: "2026-11-10" });
      expect(rows.some((r) => r.kind === "pipeline")).toBe(false);
    } finally {
      await c.close();
    }
  });

  it("Waiting honours attention.followUpDays and the profile time zone", async () => {
    const c = await setup("ing7b@example.com");
    try {
      await seedProfile(c.s, { timezone: "America/Toronto", preferences: { attention: { followUpDays: 3, savedDays: 3 } } });
      expectOk(await push(c, "## Next steps\n\n**Next:** waiting\n"));
      const followUp = (await suggestionsOf(c, (await latestDebrief(c)).id)).find((r) => r.kind === "follow_up")!;
      expect(followUp.payload).toMatchObject({ dueOn: "2026-11-06" });
    } finally {
      await c.close();
    }
  });

  it("Next round proposes a move to the next non-skipped stage kind", async () => {
    const c = await setup("ing8@example.com");
    try {
      expectOk(await push(c, GRAMMAR));
      const move = (await suggestionsOf(c, (await latestDebrief(c)).id)).find((r) => r.kind === "pipeline")!;
      expect(move.payload).toEqual({ v: 1, action: "move", kind: "hiring_manager", reason: null });

      await c.s.stage.update(c.manager.id, { status: "skipped" });
      expectOk(await push(c, `${GRAMMAR}\nExtra note.\n`));
      const skipped = (await suggestionsOf(c, (await latestDebrief(c)).id)).find((r) => r.kind === "pipeline")!;
      const after = c.stages.filter((st) => st.position > c.manager.position).find((st) => st.status !== "skipped")!;
      expect(skipped.payload).toMatchObject({ action: "move", kind: after.kind });
    } finally {
      await c.close();
    }
  });

  it.each([
    ["rejected", "rejected"],
    ["withdrawn", "withdrawn"],
  ] as const)("%s proposes closing the job", async (word, reason) => {
    const c = await setup(`ing9-${word}@example.com`);
    try {
      expectOk(await push(c, `## Next steps\n\n**Next:** ${word}\n`));
      const rows = await suggestionsOf(c, (await latestDebrief(c)).id);
      expect(rows.find((r) => r.kind === "pipeline")!.payload).toEqual({ v: 1, action: "close", kind: null, reason });
    } finally {
      await c.close();
    }
  });

  it("no later stage proposes no move", async () => {
    const c = await setup("ing10@example.com");
    try {
      const last = c.stages[c.stages.length - 1]!;
      expectOk(await push(c, "## Next steps\n\n**Next:** next round\n\n## Asked\n\n- \"Tell me about yourself\"\n", { stageId: last.id }));
      const rows = await suggestionsOf(c, (await latestDebrief(c)).id);
      expect(rows.some((r) => r.kind === "pipeline")).toBe(false);
      expect(rows.length).toBeGreaterThan(0);
    } finally {
      await c.close();
    }
  });

  it("a quote inside Why is kept only when the transcript holds it, else dropped with quote_not_found; with no transcript it is dropped without a warning", async () => {
    const c = await setup("ing11@example.com");
    try {
      expectOk(await push(c, GRAMMAR + TRANSCRIPT, { key: "debrief-kept" }));
      const kept = (await suggestionsOf(c, (await latestDebrief(c, "debrief-kept")).id))[0];
      expect(kept.quote).toBe("that is how we think about it too");
      expect(kept.warnings).toEqual([]);

      expectOk(await push(c, GRAMMAR.replace("how we think about it too", "an invented line") + TRANSCRIPT, { key: "debrief-missing", stageId: c.manager.id }));
      const missing = (await suggestionsOf(c, (await latestDebrief(c, "debrief-missing")).id))[0];
      expect(missing.quote).toBeNull();
      expect(missing.warnings).toEqual(["quote_not_found"]);

      expectOk(await push(c, GRAMMAR, { key: "debrief-none", stageId: null }));
      const none = (await suggestionsOf(c, (await latestDebrief(c, "debrief-none")).id))[0];
      expect(none.quote).toBeNull();
      expect(none.warnings).toEqual([]);
    } finally {
      await c.close();
    }
  });

  it("carries the parser's unknown_value warning and a low_match warning", async () => {
    const c = await setup("ing11b@example.com");
    try {
      const body = `## Asked\n\n- "How do you decide what to build next quarter?"\n  - **Went:** splendid\n`;
      expectOk(await push(c, body));
      const [row] = await suggestionsOf(c, (await latestDebrief(c)).id);
      expect(row.warnings).toEqual(expect.arrayContaining(["unknown_value", "low_match"]));
      expect((row.payload as { match: { similarity: number } }).match.similarity).toBeLessThan(0.75);
    } finally {
      await c.close();
    }
  });

  it("a second ingest supersedes pending suggestions of the same debrief and of earlier debriefs on the stage", async () => {
    const c = await setup("ing12@example.com");
    try {
      expectOk(await push(c, GRAMMAR));
      const first = await latestDebrief(c);
      const spy = watch();
      expectOk(await push(c, `${GRAMMAR}\n## Follow-ups\n\n- Send the deck\n`));
      const second = await latestDebrief(c);
      expect(second.id).not.toBe(first.id);
      expect((await lastResult(spy)).superseded).toBe(8);
      expect((await suggestionsOf(c, first.id)).every((r) => r.status === "superseded")).toBe(true);

      // Another document on the same stage supersedes what the second left pending.
      expectOk(await push(c, "## Asked\n\n- \"Tell me about yourself\"\n  - **Went:** wobbled\n", { key: "debrief-second-doc" }));
      const live = (await suggestionsOf(c, second.id)).filter((r) => r.status === "pending");
      expect(live).toHaveLength(0);
    } finally {
      await c.close();
    }
  });

  it("a suggestion whose fingerprint matches an accepted or rejected one on the job is dropped", async () => {
    const c = await setup("ing13@example.com");
    try {
      expectOk(await push(c, GRAMMAR));
      const rows = await suggestionsOf(c, (await latestDebrief(c)).id);
      await c.s.debriefSuggestion.update(rows[0].id, { status: "accepted", decidedAt: new Date() });
      await c.s.debriefSuggestion.update(rows[1].id, { status: "rejected", decidedAt: new Date() });
      const spy = watch();
      expectOk(await push(c, `${GRAMMAR}\nOne more thought.\n`));
      const result = await lastResult(spy);
      expect(result).toMatchObject({ created: 6, dropped: 2 });
      const fresh = await suggestionsOf(c, (await latestDebrief(c)).id);
      expect(fresh.map((r) => r.fingerprint)).not.toContain(rows[0].fingerprint);
      expect(fresh.map((r) => r.fingerprint)).not.toContain(rows[1].fingerprint);
    } finally {
      await c.close();
    }
  });

  it("the same question in a later round is proposed again", async () => {
    const c = await setup("ing14@example.com");
    try {
      expectOk(await push(c, GRAMMAR));
      for (const r of await suggestionsOf(c, (await latestDebrief(c)).id)) {
        await c.s.debriefSuggestion.update(r.id, { status: "accepted", decidedAt: new Date() });
      }
      expectOk(await push(c, GRAMMAR, { key: "debrief-hiring-manager", stageId: c.manager.id }));
      const later = await suggestionsOf(c, (await latestDebrief(c, "debrief-hiring-manager")).id);
      expect(later.filter((r) => r.kind === "asked").map((r) => r.questionKey)).toContain(questionKey("How do you decide what not to build?"));
    } finally {
      await c.close();
    }
  });

  it("re-saving the form supersedes its own accepted unapplied form rows and inserts the retyped ones", async () => {
    const c = await setup("ing15@example.com");
    try {
      const ask = (t: string) => `- "${t}"\n  - **Went:** held\n`;
      const v1 = `## Asked\n\n${ask("Tell me about yourself")}${ask("Why this company?")}${ask("What is your notice period?")}`;
      expectOk(await form(c, v1));
      const debrief = await latestDebrief(c);
      const before = await suggestionsOf(c, debrief.id);
      expect(before).toHaveLength(3);
      await c.s.debriefSuggestion.update(before[0].id, { appliedAt: new Date() });

      const v2 = `## Asked\n\n${ask("Tell me about yourself")}${ask("Why this company?")}${ask("Do you have questions for us?")}`;
      expectOk(await form(c, v2));
      const after = await suggestionsOf(c, (await latestDebrief(c)).id);
      const live = after.filter((r) => r.status !== "superseded").map((r) => (r.payload as { askedText: string }).askedText);
      // The applied row stays; the unchanged one is retyped; the removed one is gone; the new one is added.
      expect(live.sort()).toEqual(["Do you have questions for us?", "Tell me about yourself", "Why this company?"].sort());
      const superseded = after.filter((r) => r.status === "superseded").map((r) => (r.payload as { askedText: string }).askedText);
      expect(superseded.sort()).toEqual(["What is your notice period?", "Why this company?"].sort());
      expect(after.find((r) => r.id === before[0].id)).toMatchObject({ status: "accepted" });
      expect(after.filter((r) => r.status === "accepted").every((r) => r.decidedAt !== null)).toBe(true);
    } finally {
      await c.close();
    }
  });

  it("pushing the same debrief as a file after the form was accepted proposes nothing", async () => {
    const c = await setup("ing16@example.com");
    try {
      expectOk(await form(c, GRAMMAR));
      const formRows = await suggestionsOf(c, (await latestDebrief(c)).id);
      expect(formRows.length).toBe(8);
      const all = async () => (await c.s.debriefSuggestion.listAll()).length;
      const total = await all();
      const spy = watch();
      // Differs from the stored body after normalization (a transcript is added) yet carries the same suggestions.
      expectOk(await push(c, GRAMMAR + TRANSCRIPT));
      expect(spy).toHaveBeenCalledTimes(1);
      const latest = await c.s.artifact.getLatest({ opportunityId: c.opportunityId }, "debrief-recruiter-screen");
      expect(latest!.version).toBe(2);
      const result = await lastResult(spy);
      expect(result.created).toBe(0);
      expect(result.dropped).toBe(8);
      expect(await all()).toBe(total);
    } finally {
      await c.close();
    }
  });

  it("an unstaged push is ingested with stage_id null and no move suggestion", async () => {
    const c = await setup("ing17@example.com");
    try {
      expectOk(await push(c, GRAMMAR, { stageId: null, key: "debrief-loose" }));
      const debrief = await latestDebrief(c, "debrief-loose");
      expect(debrief.stageId).toBeNull();
      const rows = await suggestionsOf(c, debrief.id);
      expect(rows.length).toBeGreaterThan(0);
      expect(rows.every((r) => r.stageId === null)).toBe(true);
      expect(rows.some((r) => r.kind === "pipeline")).toBe(false);
    } finally {
      await c.close();
    }
  });

  it("a version with no grammar and under 200 characters makes a debrief row with analyzer null and no suggestions", async () => {
    const c = await setup("ing18@example.com");
    try {
      expectOk(await push(c, "Went fine, nothing to add."));
      const debrief = await latestDebrief(c);
      expect(debrief.analyzer).toBeNull();
      expect(await suggestionsOf(c, debrief.id)).toEqual([]);
    } finally {
      await c.close();
    }
  });

  it("a failing Prep read keeps the save, writes nothing and supersedes nothing, and the hook logs ingest_failed once", async () => {
    const c = await setup("ing19@example.com");
    try {
      expectOk(await push(c, GRAMMAR));
      const first = await latestDebrief(c);
      const before = (await suggestionsOf(c, first.id)).map((r) => r.status);
      expect(before.every((st) => st === "pending")).toBe(true);

      vi.spyOn(port, "listBankQuestions").mockRejectedValue(new Error("prep is down"));
      const logged = vi.spyOn(console, "error").mockImplementation(() => {});
      expectOk(await push(c, `${GRAMMAR}\nMore.\n`));
      const failures = logged.mock.calls.filter((call) => call[0] === "[debrief] ingest_failed");
      expect(failures).toHaveLength(1);
      const latest = await c.s.artifact.getLatest({ opportunityId: c.opportunityId }, "debrief-recruiter-screen");
      expect(latest!.version).toBe(2);
      expect(await c.s.debrief.listForDocument(c.opportunityId, "debrief-recruiter-screen")).toHaveLength(1);
      expect((await suggestionsOf(c, first.id)).map((r) => r.status)).toEqual(before);
    } finally {
      await c.close();
    }
  });

  it("clips a long Spine, long notes and a long story to their payload caps instead of losing the suggestion", async () => {
    const c = await setup("ing19b@example.com");
    try {
      const body = [
        "## Asked",
        "",
        '- "What is your favourite bridge to cross in winter?"',
        "  - **Went:** missed",
        `  - **Spine:** ${"s".repeat(600)}`,
        "",
        "## Did not land",
        "",
        `- ${"n".repeat(9000)}`,
        "",
        "## Landed",
        "",
        `- **Big story:** ${"b".repeat(60000)}`,
      ].join("\n");
      expectOk(await push(c, body));
      const rows = await suggestionsOf(c, (await latestDebrief(c)).id);
      expect(rows.map((r) => r.kind)).toEqual(["asked", "library", "outcome"]);
      expect((rows[0].payload as { newQuestion: { spine: string } }).newQuestion.spine).toHaveLength(500);
      expect((rows[1].payload as { bodyMd: string }).bodyMd).toHaveLength(50000);
      expect((rows[2].payload as { summaryMd: string }).summaryMd).toHaveLength(8000);
    } finally {
      await c.close();
    }
  });

  it("a status of updated with a changed stage runs a full ingest again", async () => {
    const c = await setup("ing20@example.com");
    try {
      const spy = watch();
      expectOk(await push(c, GRAMMAR, { stageId: null }));
      const unstaged = await latestDebrief(c);
      expect(unstaged.stageId).toBeNull();
      expectOk(await push(c, GRAMMAR, { stageId: c.recruiter.id }));
      expect(spy).toHaveBeenCalledTimes(2);
      const staged = await latestDebrief(c);
      expect(staged.id).toBe(unstaged.id);
      expect(staged.stageId).toBe(c.recruiter.id);
      const result = await lastResult(spy);
      expect(result).toMatchObject({ created: 8, superseded: 7 });
      const rows = await suggestionsOf(c, staged.id);
      expect(rows.filter((r) => r.status === "pending").every((r) => r.stageId === c.recruiter.id)).toBe(true);
      expect(rows.some((r) => r.kind === "pipeline" && r.status === "pending")).toBe(true);
    } finally {
      await c.close();
    }
  });

  it("writes one [debrief] log line with id, counts per kind, analyzer and codes, and no sentinel text from the notes", async () => {
    const c = await setup("ing21@example.com");
    try {
      const body = `${GRAMMAR.replace("Rambled on the pricing question.", `${SENTINEL} Jane Doe asked about pricing.`)}\n${SENTINEL} loose note.\n`;
      expectOk(await push(c, body + TRANSCRIPT.replace("cost of being wrong", `${SENTINEL} cost`)));
      const lines = infoSpy.mock.calls.filter((call) => String(call[0]).startsWith("[debrief]"));
      expect(lines).toHaveLength(1);
      const debrief = await latestDebrief(c);
      expect(lines[0][1]).toBe(debrief.id);
      expect(lines[0][2]).toEqual({ counts: { asked: 3, library: 2, follow_up: 1, outcome: 1, pipeline: 1 }, analyzer: "parser", codes: [] });
      expect(JSON.stringify(lines)).not.toContain(SENTINEL);
      expect(JSON.stringify(lines)).not.toContain("Jane");
    } finally {
      await c.close();
    }
  });
});

describe("the stored fingerprint is fingerprintOf over the shared target", () => {
  const WAITING = `# Debrief: Hiring manager\n\n## Next steps\n\n**Next:** waiting\n`;

  it.each(["asked", "library", "follow_up", "outcome", "pipeline"] as const)("%s", async (kind) => {
    const c = await setup(`target-${kind}@example.com`);
    try {
      expectOk(await push(c, GRAMMAR));
      const debrief = await latestDebrief(c);
      const rows = (await suggestionsOf(c, debrief.id)).filter((r) => r.kind === kind);
      expect(rows.length).toBeGreaterThan(0);
      for (const row of rows) {
        const stage = c.stages.find((st) => st.id === row.stageId) ?? null;
        const target = targetOf(row, { stage, stages: c.stages });
        expect(row.fingerprint).toBe(fingerprintOf({ kind, stageId: row.stageId, target }));
      }
    } finally {
      await c.close();
    }
  });

  it("the waiting follow-up, which names its stage", async () => {
    const c = await setup("target-waiting@example.com");
    try {
      expectOk(await push(c, WAITING, { key: "debrief-hiring-manager", stageId: c.manager.id }));
      const debrief = await latestDebrief(c, "debrief-hiring-manager");
      const rows = (await suggestionsOf(c, debrief.id)).filter((r) => r.kind === "follow_up");
      expect(rows).toHaveLength(1);
      const target = targetOf(rows[0], { stage: c.manager, stages: c.stages });
      expect(target).toBe(`waiting:${c.manager.id}`);
      expect(rows[0].fingerprint).toBe(fingerprintOf({ kind: "follow_up", stageId: c.manager.id, target }));
    } finally {
      await c.close();
    }
  });
});
