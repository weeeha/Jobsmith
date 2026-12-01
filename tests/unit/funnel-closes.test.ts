import { describe, expect, it } from "vitest";
import { closeRows } from "@/lib/funnel/closes";
import { selectCohort } from "@/lib/funnel/cohort";
import { buildFunnelInput } from "../fixtures/funnel/search";

describe("closeRows", () => {
  const rows = closeRows(selectCohort(buildFunnelInput("all")));

  it("match the fixture in column order", () => {
    expect(rows.map((r) => r.line)).toEqual([
      "Dropped before applying: 1 withdrawn",
      "Applied: 1 rejected, 1 ghosted",
      "Recruiter screen: 1 withdrawn",
      "Hiring manager: 1 rejected",
      "Offer: 1 accepted",
    ]);
    expect(rows.map((r) => r.total)).toEqual([1, 2, 1, 1, 1]);
  });

  it("leaves out kinds with no close, and a reopened job counts nowhere", () => {
    expect(rows.map((r) => r.kind)).toEqual(["saved", "applied", "recruiter_screen", "hiring_manager", "offer"]);
    expect(rows.reduce((n, r) => n + r.total, 0)).toBe(6);
  });

  it("is empty when nothing closed", () => {
    expect(closeRows([])).toEqual([]);
  });
});
