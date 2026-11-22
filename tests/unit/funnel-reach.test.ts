import { describe, expect, it } from "vitest";
import { selectCohort } from "@/lib/funnel/cohort";
import { REACH_KINDS, reachedRank, reachRows } from "@/lib/funnel/reach";
import { buildFunnelInput } from "../fixtures/funnel/search";

const facts = () => selectCohort(buildFunnelInput("all"));
const rank = (jobId: string) => facts().find((f) => f.job.id === jobId)!.rank;

describe("reachedRank", () => {
  it("a skipped round does not lower a conversion: J11 (Recruiter skipped, Hiring manager entered) reaches Recruiter screen", () => {
    expect(rank("j11")).toBe(3);
    const rows = reachRows(facts());
    expect(rows.find((r) => r.kind === "recruiter_screen")!.reached).toBe(6);
  });
  it("a reopened job keeps what it reached: J12 reaches Hiring manager although it is back at Recruiter", () => {
    const j12 = facts().find((f) => f.job.id === "j12")!;
    expect(j12.job.currentStageId).toBe("j12-recruiter_screen");
    expect(j12.rank).toBe(REACH_KINDS.indexOf("hiring_manager"));
  });
  it("Accepted is rank 7, after Offer; a job closed declined at Offer is rank 6", () => {
    expect(rank("j1")).toBe(7);
    const input = buildFunnelInput("all");
    const j1 = input.jobs.find((j) => j.id === "j1")!;
    const declined = { ...j1, closedReason: "declined" as const };
    expect(reachedRank(declined, input.stages.filter((s) => s.opportunityId === "j1"))).toBe(6);
  });
  it("a job with no entered stage is rank 0", () => {
    const input = buildFunnelInput("all");
    const stages = input.stages.filter((s) => s.opportunityId === "j10").map((s) => ({ ...s, enteredAt: null }));
    expect(reachedRank(input.jobs.find((j) => j.id === "j10")!, stages)).toBe(0);
  });
});

describe("reachRows", () => {
  it("the fixture's reach rows are 12, 10, 6, 5, 2, 1, 1, 1 with conversions 83%, 60%, 5 of 6, 2 of 5, 1 of 2, 1 of 1, 1 of 1", () => {
    const rows = reachRows(facts());
    expect(rows.map((r) => r.reached)).toEqual([12, 10, 6, 5, 2, 1, 1, 1]);
    expect(rows[0].conversion).toBeNull();
    expect(rows.slice(1).map((r) => r.conversion!.label)).toEqual(["83%", "60%", "5 of 6", "2 of 5", "1 of 2", "1 of 1", "1 of 1"]);
    expect(rows.map((r) => r.label)).toEqual([
      "Saved", "Applied", "Recruiter screen", "Hiring manager", "Portfolio review", "Panel", "Offer", "Accepted",
    ]);
  });
  it("share is reached over Saved as a percent, 0 when Saved is 0", () => {
    const rows = reachRows(facts());
    expect(rows.map((r) => r.share)).toEqual([100, 83, 50, 42, 17, 8, 8, 8]);
    const empty = reachRows([]);
    expect(empty.every((r) => r.share === 0 && r.reached === 0)).toBe(true);
    expect(empty[1].conversion!.label).toBe("0 of 0");
  });
  it("the tiles read Jobs 12, Applied 10, Interviews 6, Offers 1", () => {
    const rows = reachRows(facts());
    const by = (k: string) => rows.find((r) => r.kind === k)!.reached;
    expect([by("saved"), by("applied"), by("recruiter_screen"), by("offer")]).toEqual([12, 10, 6, 1]);
  });
});
