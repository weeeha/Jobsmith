import { describe, expect, it } from "vitest";
import { selectCohort } from "@/lib/funnel/cohort";
import { REACH_KINDS, reachBySource, reachedRank, reachRows, weakestStep } from "@/lib/funnel/reach";
import { makeConversion } from "@/lib/funnel/types";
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

describe("weakestStep", () => {
  it("the fixture's weakest step is Hiring manager to Portfolio review, 2 of 5", () => {
    const weakest = weakestStep(reachRows(facts()))!;
    expect([weakest.from.kind, weakest.row.kind]).toEqual(["hiring_manager", "portfolio_case"]);
    expect([weakest.row.conversion!.num, weakest.row.conversion!.den]).toEqual([2, 5]);
  });

  it("a step out of fewer than 3 jobs is never named, and with no step big enough there is none", () => {
    const row = (kind: (typeof REACH_KINDS)[number], reached: number, from: number | null) => ({
      kind, label: kind, reached, share: 0, conversion: from === null ? null : makeConversion(reached, from),
    });
    // 0 of 2 is the lowest rate here, but two jobs are too few to call a pattern.
    const rows = [row("saved", 4, null), row("applied", 2, 4), row("recruiter_screen", 0, 2)];
    expect(weakestStep(rows)!.row.kind).toBe("applied");
    expect(weakestStep([row("saved", 2, null), row("applied", 1, 2)])).toBeNull();
  });
});

describe("reachBySource", () => {
  it("splits every stage count by where the job came from, and the parts add up to the whole", () => {
    const split = reachBySource(facts());
    expect(split.map((s) => [s.key, s.reached])).toEqual([
      ["url", [3, 3, 3, 3, 2, 1, 1, 1]],
      ["text", [3, 3, 0, 0, 0, 0, 0, 0]],
      ["manual", [4, 4, 3, 2, 0, 0, 0, 0]],
      ["feed", [2, 0, 0, 0, 0, 0, 0, 0]],
    ]);
    const rows = reachRows(facts());
    rows.forEach((row, i) => expect(split.reduce((sum, s) => sum + s.reached[i], 0)).toBe(row.reached));
  });

  it("a source with no job is left out", () => {
    expect(reachBySource(facts().filter((f) => f.job.source !== "feed")).map((s) => s.key)).toEqual(["url", "text", "manual"]);
  });
});
