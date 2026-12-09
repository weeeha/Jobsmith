import { describe, expect, it } from "vitest";
import { normalizePostingMarkdown, postingSectionKind, splitPostingSections } from "@/lib/feed/posting-sections";

describe("splitPostingSections", () => {
  it("returns one untitled section for a posting with no headings", () => {
    const sections = splitPostingSections("Lead design for the fleet dashboard.\n\nYou will work with two designers.");
    expect(sections).toEqual([{ title: null, kind: "other", bodyMd: "Lead design for the fleet dashboard.\n\nYou will work with two designers." }]);
  });

  it("returns nothing for an empty posting", () => {
    expect(splitPostingSections("  \n ")).toEqual([]);
  });

  it("splits on markdown headings and keeps the text before the first one", () => {
    const md = "We build robots.\n\n## What you'll do\n\n- Lead design\n- Run research\n\n## What we're looking for\n\n- 6+ years\n\n### Benefits\n\n- Health cover";
    const sections = splitPostingSections(md);
    expect(sections.map((s) => [s.title, s.kind])).toEqual([
      [null, "other"],
      ["What you'll do", "work"],
      ["What we're looking for", "requirements"],
      ["Benefits", "benefits"],
    ]);
    expect(sections[1]!.bodyMd).toBe("- Lead design\n- Run research");
  });

  it("treats a bold line alone in its paragraph as a heading, but not bold text inside a paragraph", () => {
    const md = "**About us**\n\nAcme builds robots.\n\n**Responsibilities:**\n- Own the dashboard\n\nThis is **bold** inside a sentence.";
    const sections = splitPostingSections(md);
    expect(sections.map((s) => s.title)).toEqual(["About us", "Responsibilities"]);
    expect(sections[1]!.bodyMd).toContain("This is **bold** inside a sentence.");
  });

  it("treats a plain 'Title:' line after a blank line as a heading", () => {
    const sections = splitPostingSections("Intro text.\n\nRequirements:\n- Figma\n- Research");
    expect(sections.map((s) => [s.title, s.kind])).toEqual([
      [null, "other"],
      ["Requirements", "requirements"],
    ]);
  });

  it("drops a heading with nothing under it", () => {
    const sections = splitPostingSections("# Product Designer\n## Responsibilities\n- Design");
    expect(sections.map((s) => s.title)).toEqual(["Responsibilities"]);
  });

  it("ignores heading-like lines inside a code fence", () => {
    const sections = splitPostingSections("Text\n\n```\n## not a heading\n```");
    expect(sections).toHaveLength(1);
  });
});

describe("postingSectionKind", () => {
  it.each([
    ["About Acme Robotics", "about"],
    ["Who we are", "about"],
    ["About the role", "work"],
    ["You’ll be working on", "work"],
    ["Key responsibilities", "work"],
    ["Qualifications", "requirements"],
    ["About you", "requirements"],
    ["Nice to have", "niceToHave"],
    ["Bonus points", "niceToHave"],
    ["Perks and benefits", "benefits"],
    ["What we offer", "benefits"],
    ["Compensation", "pay"],
    ["Our hiring process", "other"],
  ])("%s is %s", (title, kind) => {
    expect(postingSectionKind(title)).toBe(kind);
  });
});

describe("normalizePostingMarkdown", () => {
  it("turns plain-text bullets into list items", () => {
    expect(normalizePostingMarkdown("• One\n• Two")).toBe("- One\n- Two");
  });
});
