import { describe, expect, it } from "vitest";
import { normalizeHeading, peopleLines, sectionLines } from "@/lib/compare/whats-new";

const texts = (lines: { text: string }[]) => lines.map((l) => l.text);

describe("normalizeHeading", () => {
  it("lowercases, drops emphasis and punctuation and collapses whitespace", () => {
    expect(normalizeHeading("  **Product.**  ")).toBe("product");
    expect(normalizeHeading("Team   &  `Leadership`!")).toBe("team leadership");
  });
});

describe("sectionLines", () => {
  it("new section: a ## or ### heading whose normalized text is new gives 'New section: Funding.'; heading text is shown without # and emphasis", () => {
    const lines = sectionLines("## Product\n\ntext", "## Product\n\ntext\n\n## **Funding**\n\n### _Seed_ round\n");
    expect(lines).toEqual([
      { rule: "new_section", text: "New section: Funding." },
      { rule: "new_section", text: "New section: Seed round." },
    ]);
  });

  it("a heading that only changes case or punctuation ('Product.' vs 'product') is not new", () => {
    expect(sectionLines("## Product.\n\nx", "## product\n\nx")).toEqual([]);
    expect(sectionLines("## Product\n", "## PRODUCT!\n")).toEqual([]);
  });

  it("removed section gives 'Removed section: Pricing.'", () => {
    expect(sectionLines("## Product\n\n## Pricing\n", "## Product\n")).toEqual([
      { rule: "removed_section", text: "Removed section: Pricing." },
    ]);
  });

  it("headings inside fenced code are ignored; #### and deeper are ignored", () => {
    const next = "## Product\n\n```\n## Fake\n```\n\n#### Deep\n\n~~~\n### Also fake\n~~~\n";
    expect(sectionLines("## Product\n", next)).toEqual([]);
    expect(sectionLines("## Product\n\n#### Deep\n", "## Product\n")).toEqual([]);
  });

  it("new sections come before removed sections, in order of appearance", () => {
    const out = sectionLines("## A\n## B\n## C\n", "## A\n## X\n## Y\n");
    expect(texts(out)).toEqual([
      "New section: X.",
      "New section: Y.",
      "Removed section: B.",
      "Removed section: C.",
    ]);
  });

  it("identical documents give no lines", () => {
    const body = "## A\n\nbody\n\n### B\n";
    expect(sectionLines(body, body)).toEqual([]);
  });
});

describe("peopleLines", () => {
  it("people: a person row name mentioned in the new text and not the old gives 'Now mentions Dana Reyes.'; the reverse gives 'No longer mentions Dana Reyes.'", () => {
    expect(peopleLines("Met with the CFO.", "Dana Reyes is the CFO.", ["Dana Reyes"])).toEqual([
      { rule: "people", text: "Now mentions Dana Reyes." },
    ]);
    expect(peopleLines("Dana Reyes is the CFO.", "Met with the CFO.", ["Dana Reyes"])).toEqual([
      { rule: "people", text: "No longer mentions Dana Reyes." },
    ]);
  });

  it("name matching is case-insensitive, whole phrase, and does not match inside a longer word", () => {
    expect(texts(peopleLines("", "talked to DANA reyes today", ["Dana Reyes"]))).toEqual(["Now mentions Dana Reyes."]);
    expect(peopleLines("", "Dana Reyesworth and Condana Reyes", ["Dana Reyes"])).toEqual([]);
    expect(peopleLines("", "Dana", ["Dana Reyes"])).toEqual([]);
    expect(texts(peopleLines("", "Zoë Müller, CTO", ["Zoë Müller"]))).toEqual(["Now mentions Zoë Müller."]);
    expect(peopleLines("", "Zoëx Müller", ["Zoë Müller"])).toEqual([]);
  });

  it("bold-led list items '- **Name**' under a heading containing people, team, leadership, panel or interviewers count as names even with no person row", () => {
    const next = "## Leadership team\n\n- **Dana Reyes** head of ops\n* **Lee Park**: CTO\n\n## Product\n\n- **Not A Person** feature\n";
    expect(texts(peopleLines("## Leadership team\n", next, []))).toEqual([
      "Now mentions Dana Reyes.",
      "Now mentions Lee Park.",
    ]);
    const panel = "### Interview panel\n- **Ann Wu**\n";
    expect(texts(peopleLines("", panel, []))).toEqual(["Now mentions Ann Wu."]);
    expect(texts(peopleLines("## People\n- **Ann Wu**\n", "## People\n", []))).toEqual(["No longer mentions Ann Wu."]);
  });

  it("a bold name already mentioned anywhere in the old text is not new", () => {
    expect(peopleLines("Ann Wu was mentioned.", "## People\n- **Ann Wu**\n", [])).toEqual([]);
  });

  it("a name found by both routes yields one line", () => {
    const next = "## People\n- **Dana Reyes** ops\n";
    expect(texts(peopleLines("## People\n", next, ["Dana Reyes"]))).toEqual(["Now mentions Dana Reyes."]);
  });

  it("order inside the people rule: new names first in order of appearance, then dropped names", () => {
    const prev = "Old Person and Gone Two were here. Kept Name.";
    const next = "Kept Name. Zed Late joined, then Abe Early... wait: Abe Early is after. Zed Late.";
    const out = peopleLines(prev, next, ["Abe Early", "Zed Late", "Kept Name", "Old Person", "Gone Two"]);
    expect(texts(out)).toEqual([
      "Now mentions Zed Late.",
      "Now mentions Abe Early.",
      "No longer mentions Old Person.",
      "No longer mentions Gone Two.",
    ]);
  });

  it("bold items inside fenced code are ignored", () => {
    expect(peopleLines("", "## People\n```\n- **Ann Wu**\n```\n", [])).toEqual([]);
  });

  it("identical documents give no lines", () => {
    const body = "## People\n- **Ann Wu**\n\nDana Reyes.";
    expect(peopleLines(body, body, ["Dana Reyes"])).toEqual([]);
  });
});
