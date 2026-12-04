import { describe, expect, it } from "vitest";
import { DEMO_RESUME_MD } from "@/lib/demo/me-resume";
import { readMeFromMarkdown } from "@/lib/me/from-markdown";

describe("readMeFromMarkdown on the demo resume", () => {
  const out = readMeFromMarkdown(DEMO_RESUME_MD);

  it("reads the name and About, and not the notice line", () => {
    expect(out.name).toBe("Lena Hartmann");
    expect(out.about).toContain("booking and scheduling flows");
    expect(out.about).not.toContain("Fictional data");
  });

  it("reads 3 roles with dates and bullets", () => {
    expect(out.experience).toHaveLength(3);
    expect(out.experience?.[0]).toMatchObject({
      role: "Senior Product Designer",
      company: "Fernhill Health",
      start: "2022-03",
      end: null,
    });
    expect(out.experience?.[0].points).toHaveLength(3);
    expect(out.experience?.[1]).toMatchObject({ role: "Product Designer", company: "Quayside Bank", start: "2018-06", end: "2022-02" });
    expect(out.experience?.[2]).toMatchObject({ company: "Atelier Norte", start: "2016-09", end: "2018-05" });
  });

  it("reads 4 skill groups and 1 education entry", () => {
    expect(out.skills?.map((g) => g.name)).toEqual(["Craft", "Research", "Tools", "Working with others"]);
    expect(out.skills?.[2].skills).toEqual(["Figma", "Framer", "Maze", "Jira"]);
    expect(out.education).toHaveLength(1);
    expect(out.education?.[0]).toMatchObject({ school: "Coastline Institute of Design", detail: "BA Communication Design", start: "2012", end: "2016" });
  });
});

describe("readMeFromMarkdown shapes", () => {
  it("splits both 'Role at Company' and 'Role, Company'", () => {
    const md = "## Experience\n\n### Lead at Acme Test\n2020 - 2021\n\n### Designer, Beta Test\n2018 - 2020\n";
    const out = readMeFromMarkdown(md);
    expect(out.experience?.map((r) => [r.role, r.company])).toEqual([
      ["Lead", "Acme Test"],
      ["Designer", "Beta Test"],
    ]);
  });

  it("reads 'Mar 2022 to now' and '2018 - 2022'", () => {
    const md = "## Experience\n\n### A at X\nMar 2022 to now\n\n### B at Y\n2018 - 2022\n";
    const out = readMeFromMarkdown(md);
    expect(out.experience?.[0]).toMatchObject({ start: "2022-03", end: null });
    expect(out.experience?.[1]).toMatchObject({ start: "2018", end: "2022" });
  });

  it("does not take text before the first ## as About", () => {
    const out = readMeFromMarkdown("# Name Here\n\nSome intro line.\n\n## Skills\n- Figma, Sketch\n");
    expect(out.about).toBeUndefined();
    expect(out.skills).toEqual([expect.objectContaining({ name: "Skills", skills: ["Figma", "Sketch"] })]);
  });

  it("takes About from ## Summary", () => {
    expect(readMeFromMarkdown("## Summary\n\nA designer.\n").about).toBe("A designer.");
  });

  it("gives nothing for a resume with no known headings", () => {
    expect(readMeFromMarkdown("# Someone\n\nJust text.\n\n## Hobbies\n- chess\n")).toEqual({});
  });
});
