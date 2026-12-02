import { readFileSync } from "node:fs";
import { describe, expect, it, test } from "vitest";
import { hasDebriefHeading, parseDebrief } from "@/lib/debrief/grammar";

const Q = (outcome: string) => `## Asked\n\n- "Why Northwind?"\n  **Went:** ${outcome}\n`;

const table: [string, string, Record<string, unknown>][] = [
  ["## Asked lower", "## asked\n- \"A?\"", { asked: [{ text: "A?" }] }],
  ["## ASKED upper", "## ASKED\n- \"A?\"", { asked: [{ text: "A?" }] }],
  ["## questions asked", "## questions asked\n- \"A?\"", { asked: [{ text: "A?" }] }],
  ["## Questions Asked: colon", "## Questions Asked:\n- \"A?\"", { asked: [{ text: "A?" }] }],
  ["## Landed", "## Landed\n- Good story", { landed: [{ text: "Good story" }] }],
  ["## What worked", "## What worked\n- Good story", { landed: [{ text: "Good story" }] }],
  ["## what did not work", "## what did not work\n- Rambled", { didNotLand: ["Rambled"] }],
  ["## Did not land", "## Did not land\n- Rambled", { didNotLand: ["Rambled"] }],
  ["## Follow-ups", "## Follow-ups\n- Email Sam", { followUps: [{ text: "Email Sam", dueOn: null }] }],
  ["## Next steps", "## Next steps\n**Next:** waiting", { next: { kind: "waiting", text: "" } }],
  [
    "heading form",
    '## Asked\n\n### 1. "Why Northwind?"\n**Went:** held',
    { asked: [{ text: "Why Northwind?", outcome: "held" }] },
  ],
  ["list form", Q("missed"), { asked: [{ text: "Why Northwind?", outcome: "missed" }] }],
  [
    "both forms in one section",
    '## Asked\n### 1. "First?"\n**Went:** held\n- "Second?"\n  **Went:** bad',
    { asked: [{ text: "First?", outcome: "held" }, { text: "Second?", outcome: "missed" }] },
  ],
  ["curly quotes", "## Asked\n- “Curly?”", { asked: [{ text: "Curly?" }] }],
  ["landed word", Q("landed"), { asked: [{ outcome: "held" }] }],
  ["good word", Q("good"), { asked: [{ outcome: "held" }] }],
  ["shaky word", Q("shaky"), { asked: [{ outcome: "wobbled" }] }],
  ["okay word", Q("okay"), { asked: [{ outcome: "wobbled" }] }],
  ["blanked word", Q("Blanked"), { asked: [{ outcome: "missed" }] }],
  ["bad word", Q("bad"), { asked: [{ outcome: "missed" }] }],
  [
    "unknown went",
    Q("fine"),
    { asked: [{ outcome: "unclear", warnings: ["unknown_value"] }], problems: [{ code: "unknown_went" }] },
  ],
  ["no went", '## Asked\n- "Why Northwind?"', { asked: [{ outcome: "unclear", warnings: [] }], problems: [] }],
  [
    "why gives quote",
    '## Asked\n- "Q?"\n  **Why:** He asked "how many people ship it" twice.',
    { asked: [{ why: 'He asked "how many people ship it" twice.', quote: "how many people ship it" }] },
  ],
  [
    "said and spine labels",
    '## Asked\n- "Q?"\n  **Went:** held\n  **Said:** I led with the metric.\n  **Spine:** Metric first, then story.',
    { asked: [{ outcome: "held", said: "I led with the metric.", spine: "Metric first, then story." }] },
  ],
  ["said and spine absent", '## Asked\n- "Q?"', { asked: [{ said: null, spine: null, quote: null, why: null }] }],
  ["rating before heading", "**Rating:** 4/5\n\n## Asked\n- \"Q?\"", { rating: 4 }],
  ["rating heading", "## Rating\n3", { rating: 3 }],
  ["rating heading with denominator", "## Rating\n5/5", { rating: 5 }],
  ["rating out of range", "**Rating:** 6/5", { rating: null, problems: [{ code: "bad_rating" }] }],
  ["rating zero", "**Rating:** 0", { rating: null, problems: [{ code: "bad_rating" }] }],
  [
    "landed titled and bare",
    "## Landed\n- **Story title:** the payments rewrite\n- A bare item",
    { landed: [{ title: "Story title", text: "the payments rewrite" }, { title: "", text: "A bare item" }] },
  ],
  [
    "due paren",
    "## Follow-ups\n- Send the case study (due 2026-11-04)",
    { followUps: [{ text: "Send the case study", dueOn: "2026-11-04" }] },
  ],
  [
    "due dot",
    "## Follow-ups\n- Send the case study · 2026-11-04",
    { followUps: [{ text: "Send the case study", dueOn: "2026-11-04" }] },
  ],
  [
    "bad date",
    "## Follow-ups\n- Send the case study (due 2026-13-40)",
    { followUps: [{ text: "Send the case study", dueOn: null }], problems: [{ code: "bad_date" }] },
  ],
  [
    "not a leap day",
    "## Follow-ups\n- Ping (due 2026-02-29)",
    { followUps: [{ dueOn: null }], problems: [{ code: "bad_date" }] },
  ],
  [
    "next then text line",
    "## Next steps\n**Next:** next round\nPanel with the design lead on Tuesday.",
    { next: { kind: "next_round", text: "Panel with the design lead on Tuesday." } },
  ],
  [
    "next same line",
    "## Next steps\n**Next:** Waiting. They will call Friday.",
    { next: { kind: "waiting", text: "They will call Friday." } },
  ],
  ["next snake case", "**Next:** next_round - Friday", { next: { kind: "next_round", text: "Friday" } }],
  ["next rejected", "**Next:** REJECTED", { next: { kind: "rejected", text: "" } }],
  ["next withdrawn", "**Next:** withdrawn, my call", { next: { kind: "withdrawn", text: "my call" } }],
  ["next unknown", "**Next:** maybe", { next: null }],
  ["empty heading", "## Asked\n\n## Landed\n- ok", { problems: [{ code: "empty_heading", detail: "Asked" }] }],
  [
    "repeated heading merges",
    '## Asked\n- "One?"\n## Landed\n- fine\n## Asked\n- "Two?"',
    { asked: [{ text: "One?" }, { text: "Two?" }], problems: [] },
  ],
  [
    "transcript never parsed",
    '## Asked\n- "Real?"\n## Transcript\n## Asked\n- "Spoken?"\nHe said hi.',
    { asked: [{ text: "Real?" }], transcript: '## Asked\n- "Spoken?"\nHe said hi.' },
  ],
  ["interviewer notes", "## Interviewer notes\nSam, design lead.", { notes: "## Interviewer notes\nSam, design lead.", hasGrammar: false }],
  ["ask item without quote", '## Asked\n- no quotes here\n- "Q?"', { asked: [{ text: "Q?" }], notes: "- no quotes here" }],
  ["crlf", '## Asked\r\n- "Q?"\r\n  **Went:** held\r\n', { asked: [{ text: "Q?", outcome: "held" }] }],
  ["plain notes", "Went fine, felt good.", { hasGrammar: false, notes: "Went fine, felt good." }],
  ["only a rating", "**Rating:** 2/5", { hasGrammar: true, rating: 2 }],
  ["empty string", "", { hasGrammar: false, asked: [], notes: "", transcript: null, problems: [] }],
];

describe("parseDebrief", () => {
  test.each(table)("%s", (_name, input, expected) => {
    expect(parseDebrief(input)).toMatchObject(expected);
  });

  it("reads the real fixture nwl-debrief-round2.md as notes with no grammar", () => {
    const parsed = parseDebrief(readFileSync("tests/fixtures/packet/nwl-debrief-round2.md", "utf8"));
    expect(parsed.hasGrammar).toBe(false);
    expect(parsed.asked).toEqual([]);
    expect(parsed.notes).toContain("Clear examples, good rapport with the panel.");
    expect(parsed.problems).toEqual([]);
  });

  it("never throws on odd input", () => {
    for (const odd of ["#", "##", "## ", "**Next:**", "**Rating:**", "- ", "\u0000", "## Asked\n**Went:**", "---\n---"]) {
      expect(() => parseDebrief(odd)).not.toThrow();
    }
  });
});

describe("parseDebrief fixes", () => {
  it("keeps prose between two rules as notes, skips real front matter", () => {
    expect(parseDebrief('---\nGreat call, went well\n---\n## Asked\n- "Q?"').notes).toContain("Great call, went well");
    expect(parseDebrief("---\nstage: Final loop\n---\nbody text").notes).toBe("body text");
  });

  it("ends the Next capture at a list item, label or heading", () => {
    const p = parseDebrief('## Asked\n- "Q?"\n**Next:** waiting\n- "Q2?"\n  **Went:** held');
    expect(p.asked.map((a) => a.text)).toEqual(["Q?", "Q2?"]);
    expect(p.next).toEqual({ kind: "waiting", text: "" });
    const f = parseDebrief("**Next:** waiting\n## Follow-ups\n- Email Sam");
    expect(f.followUps).toHaveLength(1);
  });

  it("reads an empty Went like a missing one", () => {
    const p = parseDebrief('## Asked\n- "Q?"\n  **Went:**');
    expect(p.asked[0]).toMatchObject({ outcome: "unclear", warnings: [] });
    expect(p.problems).toEqual([]);
  });

  it("parses a follow-up with 200k interior spaces in linear time", () => {
    const t = Date.now();
    const p = parseDebrief(`## Follow-ups\n- Send${" ".repeat(200_000)}the deck (due`);
    expect(Date.now() - t).toBeLessThan(500);
    expect(p.followUps).toHaveLength(1);
  });

  it("puts a Next with an unknown kind in notes and ignores a second Rating", () => {
    expect(parseDebrief("**Next:** maybe later").notes).toBe("Next: maybe later");
    const r = parseDebrief("**Rating:** 4\n**Rating:** 2");
    expect(r.rating).toBe(4);
  });
});

describe("hasDebriefHeading", () => {
  it("is true for any grammar heading or Transcript, any case", () => {
    expect(hasDebriefHeading("## Transcript\nhi")).toBe(true);
    expect(hasDebriefHeading("intro\n## WHAT WORKED")).toBe(true);
    expect(hasDebriefHeading("## Rating")).toBe(true);
  });
  it("is false for plain notes and unknown headings", () => {
    expect(hasDebriefHeading("just notes")).toBe(false);
    expect(hasDebriefHeading("## What went well")).toBe(false);
    expect(hasDebriefHeading("### Asked")).toBe(false);
  });
});
