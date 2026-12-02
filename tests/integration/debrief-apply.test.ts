import { describe, expect, it, vi } from "vitest";
import { makeTestDb, createTestUser } from "../helpers/db";
import { seedProfile } from "../helpers/profile";
import { scoped } from "@/lib/db/scoped";
import { createOpportunity } from "@/lib/pipeline/create";
import { moveOpportunity } from "@/lib/pipeline/move";
import { closeOpportunity } from "@/lib/pipeline/close";
import { upsertArtifacts, type IncomingArtifact } from "@/lib/artifacts/upsert";
import { writeManualVersion } from "@/lib/artifacts/manual";
import { applyDebrief } from "@/lib/debrief/apply";
import { saveDebriefDocument } from "@/lib/debrief/save";
import { decideGroup, editSuggestion } from "@/lib/debrief/review";
import { questionKey } from "@/lib/prep/question-key";
import { SUGGESTION_KINDS, type SuggestionKind } from "@/lib/debrief/values";
import type { QuickForm } from "@/lib/debrief/render";
import { expectFail, expectOk } from "../helpers/result";

const failure = vi.hoisted(() => ({ notes: false }));
vi.mock("@/lib/pipeline/schedule", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@/lib/pipeline/schedule")>();
  return {
    ...actual,
    appendStageOutcome: (...args: Parameters<typeof actual.appendStageOutcome>) => {
      if (failure.notes) throw new Error("stage notes write failed");
      return actual.appendStageOutcome(...args);
    },
  };
});

const NOW = new Date("2026-11-03T12:00:00Z");
const BANK_KEY = "answers-recruiter";
const BANK = [
  "# Recruiter answers",
  "",
  "## Warm up",
  "",
  '### 1. "Why this company?"',
  "",
  "**Say:** Because the team ships.",
  "",
  '### 2. "Where do you see yourself?"',
  "",
  "**Say:** Leading a small team.",
  "",
].join("\n");

const FORM: QuickForm = {
  rating: 4,
  asked: [
    { text: "Why this company?", outcome: "held" },
    { text: "Where do you see yourself?", outcome: "missed" },
    { text: "How do you decide what not to build?", outcome: "held" },
  ],
  followUps: [{ text: "Send the case study", dueOn: null }],
  next: { kind: "next_round", text: "" },
  anything: null,
};

const bankItem = (key = BANK_KEY, bodyMd = BANK): IncomingArtifact => ({
  key,
  kind: "question_bank",
  title: "Recruiter answers",
  scope: "opportunity",
  stage: null,
  bodyMd,
});

async function setup(email: string, opts: { bank?: boolean } = {}) {
  const { db, close } = await makeTestDb();
  const user = await createTestUser(db, email);
  const s = scoped(db, user.id);
  await seedProfile(s, { timezone: "UTC" });
  const created = expectOk(await createOpportunity(s, { companyName: "Northwind Traders", roleTitle: "Designer" }));
  const stages = await s.stage.listForOpportunity(created.id);
  const recruiter = stages.find((st) => st.kind === "recruiter_screen")!;
  if (opts.bank !== false) {
    expectOk(await upsertArtifacts(s, created.id, [bankItem()], { origin: "pushed", now: new Date("2026-11-01T00:00:00Z") }));
  }
  const questions = await s.prepQuestion.listForJob(created.id);
  const keyOf = (n: number) => questions.find((q) => q.number === n)?.questionKey ?? "";
  return { s, close, oppId: created.id, recruiter, keyOf };
}
type Ctx = Awaited<ReturnType<typeof setup>>;

async function saveForm(c: Ctx, form: QuickForm = FORM) {
  return expectOk(await saveDebriefDocument(c.s, c.oppId, { stageId: c.recruiter.id, form, text: null }, NOW));
}

async function acceptAll(c: Ctx, debriefId: string, kinds: readonly SuggestionKind[] = SUGGESTION_KINDS) {
  for (const kind of kinds) expectOk(await decideGroup(c.s, debriefId, kind, NOW));
}

const markOf = async (c: Ctx, key: string) => (await c.s.prepMark.find("job", c.oppId, key)) ?? null;
const eventsOf = async (c: Ctx, kind: string) => (await c.s.event.listForOpportunity(c.oppId)).filter((e) => e.kind === kind);
const suggestionsOf = async (c: Ctx) => c.s.debriefSuggestion.listForDebriefs((await c.s.debrief.listForOpportunity(c.oppId)).map((d) => d.id));

async function markOkay(c: Ctx, key: string) {
  await c.s.prepMark.applyMark({ scope: "job", opportunityId: c.oppId, questionKey: key, level: "okay", markedAt: new Date("2026-11-02T00:00:00Z"), drilled: false });
}

describe("applyDebrief", () => {
  it("the Milestone 25 scenario: one held, one missed, one new question, a follow-up and next round", async () => {
    const c = await setup("scenario@example.com");
    try {
      await markOkay(c, c.keyOf(2));
      const saved = await saveForm(c);
      await acceptAll(c, saved.debriefId);

      const r = await applyDebrief(c.s, saved.debriefId, NOW);
      expect(r).toMatchObject({
        ok: true,
        data: { counts: { marks: 2, asked: 3, newQuestions: 1, followUps: 1, notes: 1, moves: 1, closes: 0, library: 0 }, nextActionSet: true, skipped: [] },
      });

      // held unmarked -> okay, missed okay -> shaky, drill count untouched
      expect(await markOf(c, c.keyOf(1))).toMatchObject({ level: "okay", drillCount: 0 });
      expect(await markOf(c, c.keyOf(2))).toMatchObject({ level: "shaky", drillCount: 0 });

      // the newest bank version is manual and ends with our section; its new row is unfilled
      const bank = (await c.s.artifact.getLatest({ opportunityId: c.oppId }, BANK_KEY))!;
      expect(bank).toMatchObject({ origin: "manual", version: 2 });
      expect(bank.bodyMd).toContain("## Asked on 3 Nov 2026, add to the bank");
      const added = (await c.s.prepQuestion.listForJob(c.oppId)).find((q) => q.number === 3)!;
      expect(added).toMatchObject({ unfilled: true, questionKey: questionKey("How do you decide what not to build?") });
      expect(expectOk(r).added).toEqual([{ bankKey: BANK_KEY, number: 3, questionKey: added.questionKey }]);

      // asked rows carry the asked outcome and the debrief
      const asked = await c.s.askedQuestion.listForOpportunity(c.oppId);
      expect(asked.map((a) => a.outcome).sort()).toEqual(["held", "held", "missed"]);

      // next action at 09:00 the next day in the profile zone
      const opp = (await c.s.opportunity.getById(c.oppId))!;
      expect(opp.nextAction).toBe("Send the case study");
      expect(opp.nextActionAt?.toISOString()).toBe("2026-11-04T09:00:00.000Z");

      // stage notes and the move
      const stage = (await c.s.stage.listForOpportunity(c.oppId)).find((st) => st.id === c.recruiter.id)!;
      expect(stage.outcomeMd?.startsWith("Debrief 3 Nov 2026: 4 of 5.")).toBe(true);
      const current = (await c.s.stage.listForOpportunity(c.oppId)).find((st) => st.id === opp.currentStageId)!;
      expect(current.kind).toBe("hiring_manager");

      // one event, its labels the ones the app shows
      const events = await eventsOf(c, "debrief_applied");
      expect(events).toHaveLength(1);
      expect(events[0].meta).toMatchObject({
        stageLabel: "Recruiter screen",
        counts: { marks: 2, newQuestions: 1, moves: 1 },
        nextActionSet: true,
        notesAdded: true,
      });
      const movedTo = (events[0].meta as { movedTo: string }).movedTo;
      expect(movedTo).toBe("Hiring manager");

      // every accepted row and the document are marked applied
      expect((await suggestionsOf(c)).every((x) => x.appliedAt !== null)).toBe(true);
      expect((await c.s.debrief.getById(saved.debriefId))!.appliedAt).not.toBeNull();
    } finally {
      await c.close();
    }
  });

  it("only accepted rows apply: a pending and a rejected row stay unapplied and write nothing", async () => {
    const c = await setup("onlyaccepted@example.com");
    try {
      const saved = await saveForm(c);
      const all = await suggestionsOf(c);
      const askedRows = all.filter((x) => x.kind === "asked");
      const followUp = all.find((x) => x.kind === "follow_up")!;
      const outcomeRow = all.find((x) => x.kind === "outcome")!;
      const pipeline = all.find((x) => x.kind === "pipeline")!;
      // form rows arrive accepted: put the follow-up back to pending and reject the outcome and the move
      await c.s.debriefSuggestion.update(followUp.id, { status: "pending", decidedAt: null });
      await c.s.debriefSuggestion.update(outcomeRow.id, { status: "rejected", decidedAt: NOW });
      await c.s.debriefSuggestion.update(pipeline.id, { status: "rejected", decidedAt: NOW });
      for (const r of askedRows) await c.s.debriefSuggestion.update(r.id, { status: "accepted", decidedAt: NOW });

      const out = expectOk(await applyDebrief(c.s, saved.debriefId, NOW));
      expect(out.counts).toMatchObject({ asked: 3, newQuestions: 1, followUps: 0, notes: 0, moves: 0 });
      expect(out.nextActionSet).toBe(false);
      expect(out.skipped).toEqual([]);
      for (const id of [followUp.id, outcomeRow.id, pipeline.id]) {
        expect(await c.s.debriefSuggestion.getById(id)).toMatchObject({ appliedAt: null, applyError: null });
      }
      const opp = (await c.s.opportunity.getById(c.oppId))!;
      expect(opp.nextAction).toBeNull();
      expect((await c.s.stage.listForOpportunity(c.oppId)).find((st) => st.id === c.recruiter.id)!.outcomeMd ?? "").toBe("");
      expect(await eventsOf(c, "stage_moved")).toHaveLength(0);
      for (const r of askedRows) expect((await c.s.debriefSuggestion.getById(r.id))!.appliedAt).not.toBeNull();
    } finally {
      await c.close();
    }
  });

  it("the bank section is headed with the day of the interview, not the day of Apply", async () => {
    const c = await setup("askedon@example.com");
    try {
      const saved = await saveForm(c);
      await acceptAll(c, saved.debriefId);
      const applyDay = new Date("2026-11-06T12:00:00Z");
      expectOk(await applyDebrief(c.s, saved.debriefId, applyDay));
      const bank = (await c.s.artifact.getLatest({ opportunityId: c.oppId }, BANK_KEY))!;
      expect(bank.bodyMd).toContain("## Asked on 3 Nov 2026, add to the bank");
      expect(bank.bodyMd).not.toContain("6 Nov 2026");
    } finally {
      await c.close();
    }
  });

  it("a second Apply writes nothing and no second event", async () => {
    const c = await setup("second@example.com");
    try {
      const saved = await saveForm(c);
      await acceptAll(c, saved.debriefId);
      expectOk(await applyDebrief(c.s, saved.debriefId, NOW));
      const bankVersion = (await c.s.artifact.getLatest({ opportunityId: c.oppId }, BANK_KEY))!.version;
      const again = expectOk(await applyDebrief(c.s, saved.debriefId, new Date("2026-11-05T12:00:00Z")));
      expect(again).toEqual({ counts: expect.objectContaining({ marks: 0, asked: 0, notes: 0, moves: 0 }), skipped: [], nextActionSet: false, added: [] });
      expect((await c.s.artifact.getLatest({ opportunityId: c.oppId }, BANK_KEY))!.version).toBe(bankVersion);
      expect(await eventsOf(c, "debrief_applied")).toHaveLength(1);
      expect(await eventsOf(c, "stage_moved")).toHaveLength(1);
    } finally {
      await c.close();
    }
  });

  it("pushing the same debrief as a file afterwards proposes nothing", async () => {
    const c = await setup("repush@example.com");
    try {
      const body = [
        "# Debrief: Recruiter screen",
        "",
        "**Rating:** 4/5",
        "",
        "## Asked",
        "",
        '- "Why this company?"',
        "  - **Went:** held",
        "",
        "## Follow-ups",
        "",
        "- Send the case study (due 2026-11-10)",
        "",
        "## Next steps",
        "",
        "**Next:** next round",
        "",
      ].join("\n");
      const push = (bodyMd: string, day: number) =>
        upsertArtifacts(
          c.s,
          c.oppId,
          [{ key: "debrief-recruiter-screen", kind: "debrief", title: "Debrief: Recruiter screen", scope: "opportunity", stage: { id: c.recruiter.id }, bodyMd }],
          { origin: "pushed", now: new Date(`2026-11-0${day}T12:00:00Z`) },
        );
      expectOk(await push(body, 2));
      const debriefId = (await c.s.debrief.listForOpportunity(c.oppId))[0].id;
      await acceptAll(c, debriefId);
      expectOk(await applyDebrief(c.s, debriefId, NOW));
      const before = (await suggestionsOf(c)).filter((x) => x.status !== "superseded").length;

      expectOk(await push(`${body}\n## Transcript\n\nInterviewer: Why this company?\n`, 4));
      const after = await suggestionsOf(c);
      expect(after.filter((x) => x.status === "pending")).toEqual([]);
      expect(after.filter((x) => x.status !== "superseded")).toHaveLength(before);
    } finally {
      await c.close();
    }
  });

  it("a bank that is gone skips its rows with bank_gone and applies the rest; a retry after the bank returns applies them", async () => {
    const c = await setup("bankgone@example.com");
    try {
      const saved = await saveForm(c);
      await acceptAll(c, saved.debriefId);
      const newAsk = (await suggestionsOf(c)).find((x) => x.kind === "asked" && (x.payload as { newQuestion: unknown }).newQuestion)!;
      const payload = { ...(newAsk.payload as object), newQuestion: { ...(newAsk.payload as { newQuestion: object }).newQuestion, bankKey: "answers-later" } };
      expectOk(await editSuggestion(c.s, newAsk.id, payload, NOW));

      const first = expectOk(await applyDebrief(c.s, saved.debriefId, NOW));
      expect(first.skipped).toEqual([{ suggestionId: newAsk.id, code: "bank_gone" }]);
      expect(first.counts).toMatchObject({ marks: 2, asked: 2, newQuestions: 0, notes: 1, moves: 1 });
      expect(await c.s.debriefSuggestion.getById(newAsk.id)).toMatchObject({ applyError: "bank_gone", appliedAt: null, status: "accepted" });
      expect((await c.s.askedQuestion.listForOpportunity(c.oppId)).map((a) => a.questionKey)).not.toContain(questionKey("How do you decide what not to build?"));

      expectOk(await upsertArtifacts(c.s, c.oppId, [bankItem("answers-later")], { origin: "pushed", now: new Date("2026-11-03T13:00:00Z") }));
      const retry = expectOk(await applyDebrief(c.s, saved.debriefId, new Date("2026-11-03T14:00:00Z")));
      expect(retry).toMatchObject({ counts: { asked: 1, newQuestions: 1, marks: 0, notes: 0 }, skipped: [] });
      expect(retry.added[0]).toMatchObject({ bankKey: "answers-later" });
      expect(await c.s.debriefSuggestion.getById(newAsk.id)).toMatchObject({ applyError: null });
      expect((await c.s.debriefSuggestion.getById(newAsk.id))!.appliedAt).not.toBeNull();
    } finally {
      await c.close();
    }
  });

  it("a closed job skips moves and closes with closed and applies the rest", async () => {
    const c = await setup("closed@example.com");
    try {
      const form: QuickForm = { ...FORM, next: { kind: "rejected", text: "" } };
      const saved = await saveForm(c, form);
      await acceptAll(c, saved.debriefId);
      expectOk(await closeOpportunity(c.s, c.oppId, "ghosted", NOW));
      const out = expectOk(await applyDebrief(c.s, saved.debriefId, NOW));
      const pipeline = (await suggestionsOf(c)).find((x) => x.kind === "pipeline")!;
      expect(out.skipped).toEqual([{ suggestionId: pipeline.id, code: "closed" }]);
      expect(out.counts).toMatchObject({ marks: 2, closes: 0, moves: 0, notes: 1 });
      expect((await c.s.opportunity.getById(c.oppId))!.closedReason).toBe("ghosted");
    } finally {
      await c.close();
    }
  });

  it("a close applies through the owner and the event names the reason as the app shows it", async () => {
    const c = await setup("close@example.com");
    try {
      const saved = await saveForm(c, { ...FORM, next: { kind: "rejected", text: "" } });
      await acceptAll(c, saved.debriefId);
      const out = expectOk(await applyDebrief(c.s, saved.debriefId, NOW));
      expect(out.counts.closes).toBe(1);
      expect((await c.s.opportunity.getById(c.oppId))!).toMatchObject({ status: "closed", closedReason: "rejected" });
      expect((await eventsOf(c, "debrief_applied"))[0].meta).toMatchObject({ closedAs: "Rejected" });
    } finally {
      await c.close();
    }
  });

  it("a move to the column the job is in already counts as applied with no error", async () => {
    const c = await setup("samecol@example.com");
    try {
      const saved = await saveForm(c);
      await acceptAll(c, saved.debriefId);
      expectOk(await moveOpportunity(c.s, c.oppId, { kind: "hiring_manager" }, NOW));
      const out = expectOk(await applyDebrief(c.s, saved.debriefId, NOW));
      expect(out.skipped).toEqual([]);
      expect(out.counts.moves).toBe(0);
      const pipeline = (await suggestionsOf(c)).find((x) => x.kind === "pipeline")!;
      expect(pipeline.appliedAt).not.toBeNull();
      expect((await eventsOf(c, "debrief_applied"))[0].meta).not.toHaveProperty("movedTo");
    } finally {
      await c.close();
    }
  });

  it("a newer bank version than the review showed keeps its changes and ends with our section", async () => {
    const c = await setup("newer@example.com");
    try {
      const saved = await saveForm(c);
      await acceptAll(c, saved.debriefId);
      expectOk(
        await c.s.transaction((tx) =>
          writeManualVersion(
            tx,
            c.oppId,
            { key: BANK_KEY, kind: "question_bank", title: "Recruiter answers", stageId: null, bodyMd: `${BANK}\n### 3. "Extra question?"\n\n**Say:** Extra.\n`, fork: true },
            new Date("2026-11-02T00:00:00Z"),
          ),
        ),
      );
      const out = expectOk(await applyDebrief(c.s, saved.debriefId, NOW));
      expect(out.added).toMatchObject([{ bankKey: BANK_KEY, number: 4 }]);
      const body = (await c.s.artifact.getLatest({ opportunityId: c.oppId }, BANK_KEY))!.bodyMd;
      expect(body).toContain('### 3. "Extra question?"');
      expect(body.trimEnd().split("\n").slice(-6).join("\n")).toContain('### 4. "How do you decide what not to build?"');
      expect(body.indexOf("Extra question?")).toBeLessThan(body.indexOf("## Asked on 3 Nov 2026"));
    } finally {
      await c.close();
    }
  });

  it("an error halfway rolls back everything: no asked row, marks as before, suggestions unapplied, no event", async () => {
    const c = await setup("rollback@example.com");
    try {
      await markOkay(c, c.keyOf(2));
      const saved = await saveForm(c);
      await acceptAll(c, saved.debriefId);
      failure.notes = true;
      try {
        await expect(applyDebrief(c.s, saved.debriefId, NOW)).rejects.toThrow("stage notes write failed");
      } finally {
        failure.notes = false;
      }
      expect(await c.s.askedQuestion.listForOpportunity(c.oppId)).toEqual([]);
      expect(await markOf(c, c.keyOf(1))).toBeNull();
      expect((await markOf(c, c.keyOf(2)))?.level).toBe("okay");
      expect((await suggestionsOf(c)).every((x) => x.appliedAt === null)).toBe(true);
      expect(await eventsOf(c, "debrief_applied")).toEqual([]);
      expect((await c.s.artifact.getLatest({ opportunityId: c.oppId }, BANK_KEY))!.version).toBe(1);
      expect((await c.s.opportunity.getById(c.oppId))!.nextAction).toBeNull();
    } finally {
      await c.close();
    }
  });

  it("a debrief with stage_id null returns stage_required", async () => {
    const c = await setup("nostage@example.com");
    try {
      const d = await c.s.debrief.insert({ opportunityId: c.oppId, stageId: null, artifactKey: "debrief-x", input: "push", occurredAt: NOW });
      expectFail(await applyDebrief(c.s, d.id, NOW), "stage_required");
    } finally {
      await c.close();
    }
  });

  it("an unknown debrief returns not_found", async () => {
    const c = await setup("nodebrief@example.com");
    try {
      expectFail(await applyDebrief(c.s, "00000000-0000-4000-8000-000000000000", NOW), "not_found");
    } finally {
      await c.close();
    }
  });

  it("uses edited_payload over payload; an edited payload that no longer validates is skipped with invalid", async () => {
    const c = await setup("edited@example.com");
    try {
      const saved = await saveForm(c, { ...FORM, followUps: [{ text: "Send the case study", dueOn: null }], next: null });
      await acceptAll(c, saved.debriefId);
      const all = await suggestionsOf(c);
      const followUp = all.find((x) => x.kind === "follow_up")!;
      const outcomeRow = all.find((x) => x.kind === "outcome")!;
      expectOk(await editSuggestion(c.s, followUp.id, { v: 1, text: "Send the portfolio instead", dueOn: "2026-11-09" }, NOW));
      // A stored edit that was valid once and is not now (a newer shape): written below the validator.
      await c.s.debriefSuggestion.update(outcomeRow.id, { editedPayload: { v: 2, rating: 9 }, status: "accepted" });

      const out = expectOk(await applyDebrief(c.s, saved.debriefId, NOW));
      expect(out.skipped).toEqual([{ suggestionId: outcomeRow.id, code: "invalid" }]);
      expect(out.counts.notes).toBe(0);
      const opp = (await c.s.opportunity.getById(c.oppId))!;
      expect(opp.nextAction).toBe("Send the portfolio instead");
      expect(opp.nextActionAt?.toISOString()).toBe("2026-11-09T09:00:00.000Z");
    } finally {
      await c.close();
    }
  });

  it("with no accepted follow-up the next action stays as it was", async () => {
    const c = await setup("nofollow@example.com");
    try {
      await c.s.opportunity.update(c.oppId, { nextAction: "Email the recruiter", nextActionAt: new Date("2026-11-20T09:00:00Z") });
      const saved = await saveForm(c, { ...FORM, followUps: [], next: null });
      await acceptAll(c, saved.debriefId);
      const out = expectOk(await applyDebrief(c.s, saved.debriefId, NOW));
      expect(out.nextActionSet).toBe(false);
      expect(out.counts.followUps).toBe(0);
      const opp = (await c.s.opportunity.getById(c.oppId))!;
      expect(opp.nextAction).toBe("Email the recruiter");
      expect(opp.nextActionAt?.toISOString()).toBe("2026-11-20T09:00:00.000Z");
      expect((await eventsOf(c, "debrief_applied"))[0].meta).toMatchObject({ nextActionSet: false });
    } finally {
      await c.close();
    }
  });

  it("a follow-up joins the current next action instead of replacing it", async () => {
    const c = await setup("join@example.com");
    try {
      await c.s.opportunity.update(c.oppId, { nextAction: "Email the recruiter", nextActionAt: new Date("2026-11-20T09:00:00Z") });
      const saved = await saveForm(c, { ...FORM, next: null });
      await acceptAll(c, saved.debriefId);
      expectOk(await applyDebrief(c.s, saved.debriefId, NOW));
      const opp = (await c.s.opportunity.getById(c.oppId))!;
      expect(opp.nextAction).toBe("Send the case study; Email the recruiter");
      expect(opp.nextActionAt?.toISOString()).toBe("2026-11-04T09:00:00.000Z");
    } finally {
      await c.close();
    }
  });

  it("library create and append go through lib/library with the job and artifact as source", async () => {
    const c = await setup("library@example.com");
    try {
      const saved = await saveForm(c, { ...FORM, next: null, followUps: [] });
      const debrief = (await c.s.debrief.getById(saved.debriefId))!;
      const base = { debriefId: saved.debriefId, opportunityId: c.oppId, stageId: c.recruiter.id, analyzer: "parser" as const, status: "accepted" as const, decidedAt: NOW, kind: "library" as const };
      const created = { v: 1, mode: "create", itemId: null, kind: "story", title: "Retail rebuild", bodyMd: "We cut scope by a third.", questionKey: null, tags: [] };
      const [first] = await c.s.debriefSuggestion.insertMany([{ ...base, position: 90, payload: created, fingerprint: "a".repeat(16) }]);
      await acceptAll(c, saved.debriefId, ["asked"]);
      expectOk(await applyDebrief(c.s, saved.debriefId, NOW));

      const items = await c.s.libraryItem.list({ includeArchived: false });
      expect(items).toHaveLength(1);
      expect(items[0]).toMatchObject({ kind: "story", title: "Retail rebuild", sourceOpportunityId: c.oppId, sourceArtifactId: debrief.artifactId });
      expect((await c.s.debriefSuggestion.getById(first.id))!.appliedAt).not.toBeNull();

      // a second debrief row of a later day appends to the item
      const append = { ...created, mode: "append", itemId: items[0].id, bodyMd: "It also cut cost." };
      const [second] = await c.s.debriefSuggestion.insertMany([{ ...base, position: 91, payload: append, fingerprint: "b".repeat(16) }]);
      const out = expectOk(await applyDebrief(c.s, saved.debriefId, NOW));
      expect(out.counts.library).toBe(1);
      const body = (await c.s.libraryItem.getById(items[0].id))!.bodyMd;
      expect(body).toBe("We cut scope by a third.\n\nFrom the Recruiter screen at Northwind Traders, 3 Nov 2026:\n\nIt also cut cost.");
      expect((await c.s.debriefSuggestion.getById(second.id))!.appliedAt).not.toBeNull();

      // an append whose item is gone is skipped with invalid
      const gone = { ...append, itemId: "00000000-0000-4000-8000-000000000000" };
      const [third] = await c.s.debriefSuggestion.insertMany([{ ...base, position: 92, payload: gone, fingerprint: "c".repeat(16) }]);
      const last = expectOk(await applyDebrief(c.s, saved.debriefId, NOW));
      expect(last.skipped).toEqual([{ suggestionId: third.id, code: "invalid" }]);
    } finally {
      await c.close();
    }
  });

  it("two debrief rows of one document (form, then transcript) apply in (created_at, position) order", async () => {
    const c = await setup("tworows@example.com");
    try {
      const saved = await saveForm(c, { ...FORM, next: null, followUps: [], asked: [] });
      const first = (await c.s.debrief.getById(saved.debriefId))!;
      const later = await c.s.debrief.insert({
        opportunityId: c.oppId,
        stageId: c.recruiter.id,
        artifactKey: first.artifactKey,
        input: "audio",
        occurredAt: NOW,
      });
      const base = { opportunityId: c.oppId, stageId: c.recruiter.id, analyzer: "parser" as const, status: "accepted" as const, decidedAt: NOW, kind: "follow_up" as const };
      const [a, b] = await c.s.debriefSuggestion.insertMany([
        { ...base, debriefId: later.id, position: 0, payload: { v: 1, text: "Second row, first position", dueOn: "2026-11-06" }, fingerprint: "d".repeat(16) },
        { ...base, debriefId: first.id, position: 70, payload: { v: 1, text: "First row, last position", dueOn: "2026-11-06" }, fingerprint: "e".repeat(16) },
      ]);
      const out = expectOk(await applyDebrief(c.s, later.id, NOW));
      expect(out.counts.followUps).toBe(2);
      // equal due days keep the walk order: the older debrief row's suggestion comes first
      expect((await c.s.opportunity.getById(c.oppId))!.nextAction).toBe("First row, last position; Second row, first position");
      expect((await c.s.debriefSuggestion.getById(a.id))!.appliedAt).not.toBeNull();
      expect((await c.s.debriefSuggestion.getById(b.id))!.appliedAt).not.toBeNull();
      expect((await c.s.debrief.getById(first.id))!.appliedAt).not.toBeNull();
      expect((await c.s.debrief.getById(later.id))!.appliedAt).not.toBeNull();
    } finally {
      await c.close();
    }
  });
});
