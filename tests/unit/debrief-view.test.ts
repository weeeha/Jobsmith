import { describe, expect, it } from "vitest";
import type { SuggestionView } from "@/lib/debrief/review";
import type { ApplyCounts } from "@/lib/debrief/values";
import { appliedSummary, appliedTotal, effectivePayload, rowModel } from "@/lib/debrief/view";

const ctx = {
  bankTitles: { "bank-screen": "Questions for the recruiter screen" },
  stageLabels: { hiring_manager: "Hiring manager" },
  nextBank: { key: "bank-screen", title: "Questions for the recruiter screen" },
  formatDate: (day: string) => `day ${day}`,
  stageLabel: "Recruiter screen",
};

function view(over: Partial<SuggestionView>): SuggestionView {
  return {
    id: "s1",
    kind: "asked",
    analyzer: "form",
    status: "accepted",
    payload: { v: 1, text: "x", dueOn: null },
    edited: null,
    quote: null,
    warnings: [],
    applyError: null,
    applied: false,
    position: 0,
    live: { mark: null, nextAction: null },
    ...over,
  } as SuggestionView;
}

const asked = (over: Record<string, unknown> = {}) => ({
  v: 1,
  askedText: "Walk me through a launch.",
  outcome: "held",
  reason: null,
  match: { questionKey: "q1", artifactKey: "bank-screen", number: 2, questionText: "Walk me through a launch.", similarity: 1 },
  candidates: [],
  markTo: "okay",
  newQuestion: null,
  ...over,
});

const zero: ApplyCounts = { marks: 0, asked: 0, newQuestions: 0, library: 0, followUps: 0, notes: 0, moves: 0, closes: 0 };

describe("rowModel", () => {
  it("an asked row names its bank match and the mark effect from the live mark", () => {
    const m = rowModel(view({ payload: asked() as never, live: { mark: "shaky", nextAction: null } }), ctx);
    expect(m.title).toBe("Walk me through a launch.");
    expect(m.badge).toBe("Held");
    expect(m.lines[0]).toMatchObject({ kind: "text", text: "Question 2 in Questions for the recruiter screen" });
    expect(m.lines).toContainEqual({ kind: "mark", label: "Mark", from: "shaky", to: "okay", already: false });
  });

  it("an asked row the mark already matches says so instead of a change", () => {
    const m = rowModel(view({ payload: asked() as never, live: { mark: "okay", nextAction: null } }), ctx);
    expect(m.lines).toContainEqual(expect.objectContaining({ kind: "mark", already: true }));
  });

  it("an unmatched ask says 'Not in your bank' and that it adds a question to the next bank", () => {
    const payload = asked({ match: null, markTo: null, newQuestion: { question: "Q", spine: null, say: null, bankKey: "bank-screen" } });
    const m = rowModel(view({ payload: payload as never }), ctx);
    expect(m.lines[0]).toMatchObject({ text: "Not in your bank" });
    expect(m.lines.at(-1)).toMatchObject({ label: "Adds", text: "A question to Questions for the recruiter screen, flagged unfilled" });
  });

  it("a low match warns 'Check this match'", () => {
    const m = rowModel(view({ payload: asked() as never, warnings: ["low_match"] }), ctx);
    expect(m.lines).toContainEqual({ kind: "warning", text: "Check this match" });
  });

  it("the edit wins over the proposal", () => {
    const row = view({ payload: asked() as never, edited: asked({ askedText: "Edited text" }) as never });
    expect(effectivePayload<{ askedText: string }>(row).askedText).toBe("Edited text");
    expect(rowModel(row, ctx).title).toBe("Edited text");
  });

  it("a follow-up says when it is due and what next action it replaces", () => {
    const m = rowModel(
      view({ kind: "follow_up", payload: { v: 1, text: "Send the case study", dueOn: "2026-12-12" } as never, live: { mark: null, nextAction: "Call back" } }),
      ctx,
    );
    expect(m.title).toBe("Send the case study");
    expect(m.lines).toContainEqual({ kind: "text", label: "Due", text: "day 2026-12-12" });
    expect(m.lines.at(-1)).toMatchObject({ text: "Becomes your next action, due day 2026-12-12. Today it is 'Call back'." });
  });

  it("stage notes carry the rating word and the target stage", () => {
    const m = rowModel(view({ kind: "outcome", payload: { v: 1, rating: 4, summaryMd: "Went well." } as never }), ctx);
    expect(m.title).toBe("4 of 5, Good");
    expect(m.lines.at(-1)).toMatchObject({ text: "The Recruiter screen notes, after what is there" });
  });

  it("a pipeline row moves to this job's label for the kind, or closes with a plain reason", () => {
    expect(rowModel(view({ kind: "pipeline", payload: { v: 1, action: "move", kind: "hiring_manager", reason: null } as never }), ctx).title).toBe(
      "Move to Hiring manager",
    );
    expect(rowModel(view({ kind: "pipeline", payload: { v: 1, action: "close", kind: null, reason: "ghosted" } as never }), ctx).title).toBe(
      "Close the job: no reply",
    );
  });
});

describe("appliedSummary and appliedTotal", () => {
  it("counts each applied suggestion once; marks and new questions are parts of asks", () => {
    const counts = { ...zero, asked: 3, marks: 2, newQuestions: 1, followUps: 1, notes: 1, moves: 1 };
    expect(appliedTotal(counts)).toBe(6);
    expect(appliedSummary(counts, true, "Hiring manager")).toBe(
      "2 marks changed, 1 new question, next action set, stage notes added, moved to Hiring manager.",
    );
  });

  it("is empty when nothing changed", () => {
    expect(appliedSummary(zero, false, null)).toBe("");
    expect(appliedTotal(zero)).toBe(0);
  });
});
