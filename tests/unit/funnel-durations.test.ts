import { describe, expect, it } from "vitest";
import { selectCohort } from "@/lib/funnel/cohort";
import { MIN_MEDIAN_VALUES, daysText, median, medianOrFew, wholeDays } from "@/lib/funnel/median";
import { stageDays } from "@/lib/funnel/durations";
import { buildFunnelInput } from "../fixtures/funnel/search";

const rows = () => stageDays(selectCohort(buildFunnelInput("all")));
const row = (kind: string) => rows().find((r) => r.kind === kind)!;

describe("median", () => {
  it("[7,7,7,7,10,10,14,45] is 9 (8.5 rounds up), odd lists take the middle, an empty list is null", () => {
    expect(median([7, 7, 7, 7, 10, 10, 14, 45])).toBe(9);
    expect(median([45, 1, 7])).toBe(7);
    expect(median([])).toBeNull();
    expect(median([5])).toBe(5);
  });
  it("wholeDays floors elapsed time and never goes below zero", () => {
    expect(wholeDays(new Date("2026-09-01T12:00:00Z"), new Date("2026-09-03T11:59:00Z"))).toBe(1);
    expect(wholeDays(new Date("2026-09-03T12:00:00Z"), new Date("2026-09-01T12:00:00Z"))).toBe(0);
  });
  it("fewer than 3 values read 'Too few to tell'; 3 values read '7 days'; 1 day reads '1 day'", () => {
    expect(MIN_MEDIAN_VALUES).toBe(3);
    expect(medianOrFew([7, 7]).text).toBe("Too few to tell");
    expect(medianOrFew([7, 7, 7]).text).toBe("7 days");
    expect(daysText(1)).toBe("1 day");
    expect(medianOrFew([1, 1, 1]).text).toBe("1 day");
  });
});

describe("stageDays", () => {
  it("the fixture's time in stage matches the table: Saved 2 days over 11 with 1 still here; Applied 9 over 8 with 2; Recruiter 7 over 4 with 1; Hiring manager 7 over 3 with 1; Portfolio, Panel and Offer too few", () => {
    const got = rows().map((r) => [r.kind, r.median, r.count, r.stillHere, r.text]);
    expect(got).toEqual([
      ["saved", 2, 11, 1, "2 days"],
      ["applied", 9, 8, 2, "9 days"],
      ["recruiter_screen", 7, 4, 1, "7 days"],
      ["hiring_manager", 7, 3, 1, "7 days"],
      ["portfolio_case", null, 0, 1, "Too few to tell"],
      ["panel_final", null, 1, 0, "Too few to tell"],
      ["offer", null, 1, 0, "Too few to tell"],
    ]);
  });
  it("a stage closed at ends at closed_at: J3's Applied stage is 14 days", () => {
    const j3 = selectCohort(buildFunnelInput("all")).find((f) => f.job.id === "j3")!;
    const alone = stageDays([j3]).find((r) => r.kind === "applied")!;
    expect(alone).toMatchObject({ count: 1, stillHere: 0, median: null, text: "Too few to tell" });
    // three copies of the job reach the minimum, and the one value shows through
    expect(stageDays([j3, j3, j3]).find((r) => r.kind === "applied")).toMatchObject({ median: 14, text: "14 days" });
  });
  it("an open stage of an active job is still here and never in the median", () => {
    expect(row("saved").stillHere).toBe(1);
    expect(row("saved").count).toBe(11);
  });
  it("a reopened job's cleared completion makes its Recruiter stage still here, and its Hiring manager stage is not counted", () => {
    const j12 = selectCohort(buildFunnelInput("all")).filter((f) => f.job.id === "j12");
    const got = stageDays(j12);
    expect(got.find((r) => r.kind === "recruiter_screen")).toMatchObject({ count: 0, stillHere: 1 });
    expect(got.find((r) => r.kind === "hiring_manager")).toMatchObject({ count: 0, stillHere: 0 });
  });
});
