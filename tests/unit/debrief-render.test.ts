import { describe, expect, it } from "vitest";
import { parseDebrief } from "@/lib/debrief/grammar";
import { composeBody, quickFormSchema, renderDebrief, type QuickForm } from "@/lib/debrief/render";

const empty: QuickForm = { rating: null, asked: [], followUps: [], next: null, anything: null };

describe("renderDebrief", () => {
  it("renders every field and parses it back to the same values", () => {
    const form: QuickForm = {
      rating: 4,
      asked: [
        { text: "How do you decide what not to build?", outcome: "held", said: "I cut by evidence.", spine: "evidence first" },
        { text: "Tell me (briefly) about a conflict", outcome: "missed", why: "I blanked." },
      ],
      followUps: [{ text: "Send the case study", dueOn: "2026-11-04" }, { text: "Share two availability slots", dueOn: null }],
      next: { kind: "next_round", text: "They will send times." },
      anything: "Nice team.",
    };
    const md = renderDebrief(form, { stageLabel: "Recruiter screen" });
    const parsed = parseDebrief(md);
    expect(md.startsWith("# Debrief: Recruiter screen")).toBe(true);
    expect(parsed.rating).toBe(4);
    expect(parsed.asked.map((a) => [a.text, a.outcome])).toEqual([
      ["How do you decide what not to build?", "held"],
      ["Tell me (briefly) about a conflict", "missed"],
    ]);
    expect(parsed.asked[0]).toMatchObject({ said: "I cut by evidence.", spine: "evidence first" });
    expect(parsed.asked[1].why).toBe("I blanked.");
    expect(parsed.followUps).toEqual([
      expect.objectContaining({ text: "Send the case study", dueOn: "2026-11-04" }),
      expect.objectContaining({ text: "Share two availability slots", dueOn: null }),
    ]);
    expect(parsed.next).toEqual({ kind: "next_round", text: "They will send times." });
    expect(parsed.notes).toBe("## Anything else\nNice team.");
    expect(parsed.problems).toEqual([]);
  });

  it("title says (transcribed) for a server transcription", () => {
    const md = renderDebrief({ ...empty, rating: 3 }, { stageLabel: "Panel", transcribed: true });
    expect(md.startsWith("# Debrief: Panel (transcribed)")).toBe(true);
  });

  it("replaces a double quote inside a question with a single quote so the list form parses", () => {
    const md = renderDebrief({ ...empty, asked: [{ text: 'What does "done" mean?', outcome: "held" }] }, { stageLabel: "X" });
    expect(parseDebrief(md).asked.map((a) => a.text)).toEqual(["What does 'done' mean?"]);
  });

  it("collapses newlines in a field to spaces", () => {
    const md = renderDebrief({ ...empty, asked: [{ text: "Line one\nline two", outcome: "wobbled", why: "a\nb" }] }, { stageLabel: "X" });
    const a = parseDebrief(md).asked[0];
    expect([a.text, a.why, a.outcome]).toEqual(["Line one line two", "a b", "wobbled"]);
  });

  it("omits empty sections and renders an empty string for a form with no content", () => {
    expect(renderDebrief(empty, { stageLabel: "X" })).toBe("");
    const md = renderDebrief({ ...empty, rating: 2 }, { stageLabel: "X" });
    expect(md).not.toContain("## ");
  });
});

describe("renderDebrief round trip of awkward text", () => {
  it("keeps a follow-up that ends like a due date but has none", () => {
    const cases: [string, string][] = [
      ["Send it (due Friday)", "Send it (due: Friday)"],
      ["Send it (DUE soon)", "Send it (DUE: soon)"],
      ["Call back · 2026-11-05", "Call back - 2026-11-05"],
    ];
    for (const [text, back] of cases) {
      const p = parseDebrief(renderDebrief({ ...empty, followUps: [{ text, dueOn: null }] }, { stageLabel: "X" }));
      expect(p.followUps.map((f) => [f.text, f.dueOn])).toEqual([[back, null]]);
      expect(p.problems).toEqual([]);
    }
    const p = parseDebrief(renderDebrief({ ...empty, followUps: [{ text: "Send it (due Friday)", dueOn: null }] }, { stageLabel: "X" }));
    expect(p.followUps[0].text).toBe("Send it (due: Friday)");
  });

  it("keeps next text that starts with a marker or a bold label", () => {
    for (const [text, back] of [["1. Book a room", "1. Book a room"], ["**Rating:** 3", "**Rating:** 3"], ["* star", "* star"], ["- dash", "dash"], ["1) paren", "1) paren"]]) {
      const p = parseDebrief(renderDebrief({ ...empty, next: { kind: "next_round", text } }, { stageLabel: "X" }));
      expect(p.next).toEqual({ kind: "next_round", text: back });
      expect(p.rating).toBeNull();
      expect(p.problems).toEqual([]);
    }
  });

  it("keeps structural-looking lines in anything else as notes", () => {
    for (const line of ["## Transcript", "## Asked", "**Rating:** 4", "**Next:** waiting", "# Title"]) {
      const anything = `before\n${line}\n- "A?"\nafter`;
      const p = parseDebrief(renderDebrief({ ...empty, anything }, { stageLabel: "X" }));
      expect(p.notes).toBe(`## Anything else\nbefore\n\\${line}\n- "A?"\nafter`);
      expect([p.rating, p.next, p.transcript, p.asked, p.problems]).toEqual([null, null, null, [], []]);
    }
  });
});

describe("composeBody", () => {
  it("keeps pasted text holding a grammar heading and wraps other text under ## Transcript", () => {
    expect(composeBody({ formMd: null, text: "## Asked\n- \"A?\"" })).toBe("## Asked\n- \"A?\"");
    expect(composeBody({ formMd: null, text: "just talk" })).toBe("## Transcript\n\njust talk");
    expect(composeBody({ formMd: null, text: null })).toBe("");
  });
  it("puts the form first, then the text, one blank line between", () => {
    expect(composeBody({ formMd: "# Debrief: X\n", text: "just talk" })).toBe("# Debrief: X\n\n## Transcript\n\njust talk");
  });
});

describe("quickFormSchema", () => {
  it("rejects 7 follow-ups with 'Six follow-ups at most.'", () => {
    const followUps = Array.from({ length: 7 }, (_, i) => ({ text: `f${i}`, dueOn: null }));
    const r = quickFormSchema.safeParse({ ...empty, followUps });
    expect(r.success).toBe(false);
    expect(r.success ? "" : r.error.issues[0].message).toBe("Six follow-ups at most.");
  });
  it("bounds rating, asked text and dates", () => {
    expect(quickFormSchema.safeParse({ ...empty, rating: 6 }).success).toBe(false);
    expect(quickFormSchema.safeParse({ ...empty, asked: [{ text: "  ", outcome: "held" }] }).success).toBe(false);
    expect(quickFormSchema.safeParse({ ...empty, asked: [{ text: "x".repeat(301), outcome: "held" }] }).success).toBe(false);
    expect(quickFormSchema.safeParse({ ...empty, followUps: [{ text: "a", dueOn: "11/04" }] }).success).toBe(false);
    expect(quickFormSchema.safeParse({ ...empty, rating: 5, asked: [{ text: "a  b", outcome: "held" }] }).success).toBe(true);
  });
});
