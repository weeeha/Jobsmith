import { describe, expect, it } from "vitest";
import { prepBySection, recentFitGaps, skillMentions } from "@/lib/me/strengths";
import type { MarkLevel } from "@/lib/prep/values";

type Q = { opportunityId: string; slug: string; section: string | null; questionKey: string };

// Builds `n` questions in one job and section; `levels` marks the first ones in order.
function block(job: string, section: string | null, levels: (MarkLevel | null)[], marks: Map<string, Map<string, MarkLevel>>): Q[] {
  const out: Q[] = [];
  levels.forEach((level, i) => {
    const questionKey = `${job}-${section ?? "none"}-${i}`;
    out.push({ opportunityId: job, slug: `slug-${job}`, section, questionKey });
    if (level !== null) {
      const inner = marks.get(job) ?? new Map<string, MarkLevel>();
      inner.set(questionKey, level);
      marks.set(job, inner);
    }
  });
  return out;
}

const S = "solid" as const;
const O = "okay" as const;
const K = "shaky" as const;

describe("prepBySection", () => {
  it("sorts the draft's sections and links only the two weakest", () => {
    const marks = new Map<string, Map<string, MarkLevel>>();
    const questions = [
      ...block("a", "Collaboration", [S, S, S, S, O, O, O, K, K], marks),
      ...block("a", "Leadership", [S, O, O, K, K, K, K, null], marks),
      ...block("a", "Metrics and impact", [S, O, K, K, K, null], marks),
    ];
    const rows = prepBySection(questions, marks);
    expect(rows.map((r) => [r.section, r.total, r.solid, r.okay, r.shaky, r.unmarked])).toEqual([
      ["Leadership", 8, 1, 2, 4, 1],
      ["Metrics and impact", 6, 1, 1, 3, 1],
      ["Collaboration", 9, 4, 3, 2, 0],
    ]);
    expect(rows[0].drillHref).toBe("/jobs/slug-a/drill?section=Leadership");
    expect(rows[1].drillHref).toBe("/jobs/slug-a/drill?section=Metrics%20and%20impact");
    expect(rows[2].drillHref).toBeNull();
  });

  it("sections group across banks and the drill opens the shakiest job", () => {
    const marks = new Map<string, Map<string, MarkLevel>>();
    const questions = [
      ...block("a", "Leadership", [K, S], marks),
      ...block("b", " leadership ", [K, K, K], marks),
      ...block("c", "LEADERSHIP", [K, K, K], marks),
    ];
    const rows = prepBySection(questions, marks);
    expect(rows).toHaveLength(1);
    expect(rows[0]).toMatchObject({ section: "Leadership", total: 8, shaky: 7, solid: 1 });
    // b and c tie on three shaky: the slug A to Z wins, with that job's own spelling.
    expect(rows[0].drillHref).toBe("/jobs/slug-b/drill?section=%20leadership%20");
  });

  it("puts questions with no section in Other questions, with no drill link", () => {
    const marks = new Map<string, Map<string, MarkLevel>>();
    const questions = [
      ...block("a", null, [K, K], marks),
      ...block("a", "   ", [K], marks),
      ...block("a", "Craft", [K, S], marks),
    ];
    const rows = prepBySection(questions, marks);
    const other = rows.find((r) => r.section === "Other questions");
    expect(other).toMatchObject({ total: 3, shaky: 3, drillHref: null });
    expect(rows.find((r) => r.section === "Craft")?.drillHref).toBe("/jobs/slug-a/drill?section=Craft");
  });

  it("ignores another job's mark on the same question key", () => {
    const marks = new Map<string, Map<string, MarkLevel>>([["b", new Map([["k", "shaky"]])]]);
    const rows = prepBySection([{ opportunityId: "a", slug: "a", section: "Craft", questionKey: "k" }], marks);
    expect(rows[0]).toMatchObject({ unmarked: 1, shaky: 0, drillHref: null });
  });
});

describe("skillMentions", () => {
  const postings = ["We use C++ and Node.js daily", "UX/UI design with Figma", "JavaScript only", "  "];

  it("skill matching respects word edges", () => {
    const rows = skillMentions(["C++", "Node.js", "UX/UI", "Java", "figma", "Script"], postings);
    const count = (name: string) => rows.find((r) => r.skill === name)?.count;
    expect(count("C++")).toBe(1);
    expect(count("Node.js")).toBe(1);
    expect(count("UX/UI")).toBe(1);
    expect(count("figma")).toBe(1);
    expect(count("Java")).toBe(0);
    expect(count("Script")).toBe(0);
  });

  it("matches a skill that holds a hyphen or a slash", () => {
    const rows = skillMentions(["CI-CD", "A/B testing"], ["Own our CI-CD pipeline and A/B testing"]);
    expect(rows.map((r) => r.count)).toEqual([1, 1]);
  });

  it("sorts by count then name, counts a repeated skill once and leaves out blanks", () => {
    const rows = skillMentions(["Figma", "figma", "", "Node.js", "Axure"], ["Figma and Node.js", "Figma", "x"]);
    expect(rows).toEqual([
      { skill: "Figma", count: 2 },
      { skill: "Node.js", count: 1 },
      { skill: "Axure", count: 0 },
    ]);
  });

  it("does not count a blank posting as a job", () => {
    expect(skillMentions(["Figma"], ["", "   "])).toEqual([{ skill: "Figma", count: 0 }]);
  });
});

describe("recentFitGaps", () => {
  const fit = (score: number, scoredAt: string, cons: string[]) => ({
    v: 1,
    score,
    summary: "ok",
    pros: [],
    cons,
    modelId: "m",
    scoredAt,
  });
  const job = (n: number, f: unknown) => ({ slug: `job-${n}`, roleTitle: `Role ${n}`, companyName: "Fernhill Health", fit: f });

  it("takes the 5 newest by scoredAt, skips unparseable fit and keeps cons as written", () => {
    const jobs = [
      job(1, fit(70, "2026-11-01T10:00:00.000Z", ["Needs  Odd   spacing."])),
      job(2, fit(60, "2026-11-02T10:00:00.000Z", [])),
      job(3, { nope: true }),
      job(4, null),
      job(5, fit(55, "2026-11-05T10:00:00.000Z", ["Gap A"])),
      job(6, fit(80, "2026-11-04T10:00:00.000Z", ["Gap B"])),
      job(7, fit(65, "2026-11-03T10:00:00.000Z", ["Gap C"])),
      job(8, fit(50, "2026-11-06T10:00:00.000Z", ["Gap D"])),
    ];
    const rows = recentFitGaps(jobs);
    expect(rows.map((r) => r.slug)).toEqual(["job-8", "job-5", "job-6", "job-7", "job-2"]);
    expect(rows[4].cons).toEqual([]);
    expect(rows[0].scoredAt).toEqual(new Date("2026-11-06T10:00:00.000Z"));
    expect(recentFitGaps([jobs[0]])[0].cons).toEqual(["Needs  Odd   spacing."]);
  });
});
