import { describe, expect, it } from "vitest";
import type { CloseRow } from "@/lib/funnel/closes";
import type { CompanyRow } from "@/lib/funnel/companies";
import type { StageDaysRow } from "@/lib/funnel/durations";
import type { FunnelReport } from "@/lib/funnel/report";
import { makeConversion } from "@/lib/funnel/types";
import type { Bar } from "@/lib/funnel/weekly";
import {
  addedFinding, closeLines, goalFoot, companiesFinding, outcomesFinding, responseFinding, stagesFinding, timeFinding, topCompanies,
} from "@/lib/reports/findings";

type Parts = {
  jobs?: number; applied?: number; offers?: number; responded?: number; noResponse?: number; waiting?: number;
  stageDays?: StageDaysRow[]; closes?: CloseRow[]; companies?: CompanyRow[];
};

/** The demo's numbers unless a test says otherwise. */
function report(parts: Parts = {}): FunnelReport {
  const responded = parts.responded ?? 8;
  const noResponse = parts.noResponse ?? 1;
  const rate = makeConversion(responded, responded + noResponse);
  return {
    window: "all",
    searchStartedOn: null,
    tiles: { jobs: parts.jobs ?? 14, applied: parts.applied ?? 11, interviews: 8, offers: parts.offers ?? 1, responseRate: rate },
    reached: [],
    reachedBySource: [],
    stageDays: parts.stageDays ?? [],
    response: { responded, noResponse, waiting: parts.waiting ?? 2, rate, medianDays: 2, medianText: "2 days", medianCount: 8 },
    weekly: { unit: "week", bars: [] },
    responseBySource: [],
    responseByCv: [],
    closes: parts.closes ?? [],
    companies: parts.companies ?? [],
    debriefs: null,
  };
}

const days = (kind: StageDaysRow["kind"], label: string, median: number | null): StageDaysRow => ({
  kind, label, median, count: median === null ? 1 : 9, stillHere: 0, text: median === null ? "Too few to tell" : `${median} days`,
});
const bars = (counts: number[]): Bar[] => counts.map((count, i) => ({ key: `w${i}`, label: `w${i}`, count, share: 0 }));
const company = (name: string, daysActive: number): CompanyRow => ({
  companyId: name, name, jobs: 1, furthest: "applied", furthestLabel: "Applied", active: 1, closed: {}, daysActive,
});

describe("card findings", () => {
  it("stages: applied of saved, and the offers", () => {
    expect(stagesFinding(report())).toEqual({ figure: "11 of 14", text: "saved jobs were applied to, and 1 reached an offer" });
  });
  it("stages: no offer yet, nothing applied to, one job", () => {
    expect(stagesFinding(report({ offers: 0 })).text).toBe("saved jobs were applied to, and none reached an offer yet");
    expect(stagesFinding(report({ applied: 0, offers: 0 })).figure).toBe("0 of 14");
    expect(stagesFinding(report({ jobs: 1, applied: 1, offers: 0 })).text).toBe("saved job was applied to, and none reached an offer yet");
  });
  it("added: this week and the total of the weeks shown", () => {
    expect(addedFinding(bars([1, 1, 1, 0, 1, 1, 1, 5]))).toEqual({ figure: "5", text: "this week, 11 in the last 8 weeks" });
    expect(addedFinding(bars([0, 0, 0, 0, 0, 0, 0, 0]))).toEqual({ figure: "0", text: "this week, 0 in the last 8 weeks" });
  });
  it("added with a goal: says how this week stands against it", () => {
    expect(addedFinding(bars([1, 5]), 3)).toEqual({ figure: "5", text: "this week, 2 over the goal of 3" });
    expect(addedFinding(bars([1, 2]), 3)).toEqual({ figure: "2", text: "this week, 1 short of the goal of 3" });
    expect(addedFinding(bars([1, 3]), 3)).toEqual({ figure: "3", text: "this week, right on the goal of 3" });
  });
  it("goal foot: no goal, or how many of the shown weeks met it", () => {
    expect(goalFoot(bars([1, 3, 4]), null)).toBe("No weekly goal set");
    expect(goalFoot(bars([1, 3, 4]), 3)).toBe("Met the goal of 3 in 2 of the last 3 weeks");
  });
  it("response: replies over the applications that have an answer either way", () => {
    expect(responseFinding(report())).toEqual({ figure: "8 of 9", text: "applications got a reply" });
    expect(responseFinding(report({ responded: 1, noResponse: 0 }))).toEqual({ figure: "1 of 1", text: "application got a reply" });
  });
  it("response: never 0 of 0", () => {
    expect(responseFinding(report({ responded: 0, noResponse: 0, waiting: 2 }))).toEqual({
      figure: "2", text: "applications are still waiting for a reply",
    });
    expect(responseFinding(report({ responded: 0, noResponse: 0, waiting: 0 }))).toEqual({ figure: "0", text: "applications so far" });
  });
  it("time: the wait after applying, else the first stage with a median, else too few", () => {
    const rows = [days("saved", "Saved", 1), days("applied", "Applied", 4), days("panel_final", "Panel", null)];
    expect(timeFinding(report({ stageDays: rows }))).toEqual({ figure: "4 days", text: "median wait after applying" });
    expect(timeFinding(report({ stageDays: [days("saved", "Saved", 1), days("applied", "Applied", null)] }))).toEqual({
      figure: "1 day", text: "median time in Saved",
    });
    expect(timeFinding(report({ stageDays: [days("applied", "Applied", null)] }))).toEqual({
      figure: "Too few", text: "jobs to tell how long a stage takes",
    });
    expect(timeFinding(report())).toEqual({ figure: "Too few", text: "jobs to tell how long a stage takes" });
  });
  const closes: CloseRow[] = [
    { kind: "applied", label: "Applied", total: 1, reasons: { ghosted: 1 }, line: "" },
    { kind: "recruiter_screen", label: "Recruiter screen", total: 1, reasons: { withdrawn: 1 }, line: "" },
    { kind: "panel_final", label: "Panel", total: 3, reasons: { rejected: 2, declined: 1 }, line: "" },
  ];
  it("outcomes: closed of all jobs", () => {
    expect(outcomesFinding(report({ closes: closes.slice(0, 2) }))).toEqual({ figure: "2 of 14", text: "jobs are closed" });
    expect(outcomesFinding(report())).toEqual({ figure: "0 of 14", text: "jobs are closed" });
  });
  it("closeLines: one line per reason and stage, most jobs first, stage order among equals", () => {
    expect(closeLines(closes)).toEqual([
      { key: "panel_final-rejected", label: "Rejected at panel", count: 2 },
      { key: "applied-ghosted", label: "Ghosted after applying", count: 1 },
      { key: "recruiter_screen-withdrawn", label: "Withdrew at recruiter screen", count: 1 },
      { key: "panel_final-declined", label: "Declined at panel", count: 1 },
    ]);
    expect(closeLines([{ kind: "saved", label: "Dropped before applying", total: 1, reasons: { withdrawn: 1 }, line: "" }])[0].label).toBe(
      "Withdrew before applying",
    );
    expect(closeLines([])).toEqual([]);
  });
  it("companies: the count, and the top rows by days active then name", () => {
    const rows = [company("Brightwater Games", 24), company("Tidepool Bank", 52), company("Acme Robotics", 24)];
    expect(companiesFinding(report({ companies: rows }))).toEqual({ figure: "3", text: "companies, most days active first" });
    expect(companiesFinding(report({ companies: rows.slice(0, 1) }))).toEqual({ figure: "1", text: "company" });
    expect(topCompanies(rows, 2).map((r) => r.name)).toEqual(["Tidepool Bank", "Acme Robotics"]);
    expect(rows[0].name).toBe("Brightwater Games");
  });
});
