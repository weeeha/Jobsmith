import { describe, expect, it } from "vitest";
import { companyRows } from "@/lib/funnel/companies";
import { selectCohort } from "@/lib/funnel/cohort";
import { buildFunnelInput, FUNNEL_NOW } from "../fixtures/funnel/search";

describe("companyRows", () => {
  const rows = companyRows(selectCohort(buildFunnelInput("all")), FUNNEL_NOW);
  const summary = rows.map((r) => [r.name, r.jobs, r.furthestLabel, r.active, r.daysActive]);

  it("matches the fixture, ordered by jobs then name", () => {
    // Computed by hand. Adatum: 09-08 to 11-20 (J5 active) 73. Cedar Hill: 10-12 to 11-20 39.
    // Maple Row: 10-05 to 11-20 46. Tailspin: 09-15 to 11-20 66. Harbor Lane: 10-01 to 11-20 50.
    // Northwind: 09-01 to the last close 10-05, 34.
    expect(summary).toEqual([
      ["Northwind Traders", 3, "Accepted", 0, 34],
      ["Adatum Works", 2, "Applied", 1, 73],
      ["Cedar Hill", 2, "Hiring manager", 2, 39],
      ["Maple Row", 2, "Saved", 1, 46],
      ["Tailspin Studio", 2, "Recruiter screen", 1, 66],
      ["Harbor Lane", 1, "Portfolio review", 1, 50],
    ]);
  });

  it("counts closes by reason", () => {
    const by = (name: string) => rows.find((r) => r.name === name)!.closed;
    expect(by("Northwind Traders")).toEqual({ accepted: 1, rejected: 2 });
    expect(by("Adatum Works")).toEqual({ ghosted: 1 });
    expect(by("Cedar Hill")).toEqual({});
    expect(by("Maple Row")).toEqual({ withdrawn: 1 });
    expect(by("Tailspin Studio")).toEqual({ withdrawn: 1 });
  });
});
