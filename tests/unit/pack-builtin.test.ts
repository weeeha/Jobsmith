import { describe, expect, it } from "vitest";
import { builtinPacks } from "@/lib/packs/builtin";

const productDesign = () => builtinPacks().find((p) => p.id === "product-design")!;

describe("built-in packs", () => {
  it("every built-in file passes the schema", () => {
    const packs = builtinPacks();
    expect(packs.length).toBeGreaterThan(0);
    expect(new Set(packs.map((p) => p.id)).size).toBe(packs.length);
  });

  it("product design keeps today's labels and columns", () => {
    const pairs = Object.entries(productDesign().stages).map(([kind, s]) => [kind, s.label, s.column, s.hidden]);
    expect(pairs).toEqual([
      ["saved", "Saved", "Saved", false],
      ["applied", "Applied", "Applied", false],
      ["recruiter_screen", "Recruiter screen", "Recruiter", false],
      ["hiring_manager", "Hiring manager", "Hiring manager", false],
      ["portfolio_case", "Portfolio review", "Portfolio / case", false],
      ["panel_final", "Panel", "Panel / final", false],
      ["offer", "Offer", "Offer", false],
    ]);
  });

  it("product design keeps today's seniority list", () => {
    expect(productDesign().seniority.map((s) => [s.value, s.label])).toEqual([
      ["mid", "Mid"],
      ["senior", "Senior"],
      ["staff", "Staff"],
      ["principal", "Principal"],
      ["manager", "Manager"],
    ]);
  });

  it("product design has empty extraction and scoring addenda", () => {
    const { prompts } = productDesign();
    expect(prompts.extractPosting).toBe("");
    expect(prompts.scoreFit).toBe("");
  });

  it("product design question counts are 10, 12, 8 and 12", () => {
    expect(productDesign().prep.questionCounts).toEqual({
      recruiter_screen: 10,
      hiring_manager: 12,
      portfolio_case: 8,
      panel_final: 12,
    });
  });

  it("product design name is 'Product design' at version 1", () => {
    const pack = productDesign();
    expect(pack.name).toBe("Product design");
    expect(pack.version).toBe(1);
  });

  it("product design seed matches the six rows of the seed baseline and carries no pay", () => {
    const seed = productDesign().seed!;
    expect(seed.jobs.map((j) => [j.company, j.roleTitle, j.location, j.workMode, j.stage, j.closed ?? null])).toEqual([
      ["Acme Robotics", "Senior Product Designer", "Remote", "remote", "saved", null],
      ["Acme Robotics", "Staff Product Designer", "Remote", "remote", "applied", null],
      ["Northwind Labs", "Product Designer", "Berlin, Germany", "hybrid", "recruiter_screen", null],
      ["Northwind Labs", "Design Lead", "Berlin, Germany", "hybrid", "hiring_manager", null],
      ["Lumen Health", "Product Design Manager", "Remote", "remote", "portfolio_case", null],
      ["Lumen Health", "Principal Product Designer", "Remote", "remote", "panel_final", "rejected"],
    ]);
    expect(JSON.stringify(seed)).not.toMatch(/comp(Min|Max|Currency)|salary/i);
  });
});
