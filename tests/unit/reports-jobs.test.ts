import { describe, expect, it } from "vitest";
import type { FunnelJobRow, FunnelStageRow, JobFacts } from "@/lib/funnel/types";
import { recentWeekBars, weeklyBars } from "@/lib/funnel/weekly";
import { closedFacts, jobLines, lastActivity, reachedAtLeast, slowestInStage } from "@/lib/reports/jobs";
import type { StageKind } from "@/lib/pipeline/kinds";

const KINDS: StageKind[] = ["saved", "applied", "recruiter_screen", "hiring_manager", "portfolio_case", "panel_final", "offer"];
const day = (d: string) => new Date(`${d}T12:00:00Z`);

/** A job that entered each kind in `entered` on the given day; every stage but the last is complete the day the next began. */
function fact(id: string, company: string, entered: [StageKind, string][], closed?: { reason: FunnelJobRow["closedReason"]; on: string }): JobFacts {
  const stages: FunnelStageRow[] = entered.map(([kind, on], i) => ({
    id: `${id}-${kind}`, opportunityId: id, kind, position: KINDS.indexOf(kind), status: "done",
    enteredAt: day(on), completedAt: i < entered.length - 1 ? day(entered[i + 1][1]) : null,
  }));
  const last = stages[stages.length - 1];
  const job: FunnelJobRow = {
    id, companyId: `c-${company}`, companyName: company, source: "manual" as FunnelJobRow["source"], createdAt: day(entered[0][1]),
    status: closed ? "closed" : "active", closedReason: closed?.reason ?? null, closedAt: closed ? day(closed.on) : null,
    closedStageId: closed ? last.id : null, currentStageId: last.id,
  };
  return { job, stages, startedAt: day(entered[0][1]), rank: Math.max(...entered.map(([k]) => KINDS.indexOf(k))) };
}

const A = fact("a", "Kestrel Freight", [["saved", "2026-11-01"], ["applied", "2026-11-03"], ["recruiter_screen", "2026-11-10"]]);
const B = fact("b", "Acme Robotics", [["saved", "2026-11-02"], ["applied", "2026-11-20"]]);
const C = fact("c", "Tidepool Bank", [["saved", "2026-10-01"], ["applied", "2026-10-05"]], { reason: "ghosted", on: "2026-11-15" });
const D = fact("d", "Acme Robotics", [["saved", "2026-11-25"]]);
const FACTS = [A, B, C, D];
const NOW = day("2026-12-01");
const TITLES = [
  { id: "a", slug: "kestrel-lead", roleTitle: "Lead Product Designer" },
  { id: "b", slug: "acme-staff", roleTitle: "Staff Product Designer" },
  { id: "c", slug: "tidepool-senior", roleTitle: "Senior Product Designer" },
];

describe("jobLines", () => {
  it("names each job, with its current stage or how it closed", () => {
    expect(jobLines([A, C], TITLES)).toEqual([
      { id: "a", slug: "kestrel-lead", roleTitle: "Lead Product Designer", companyName: "Kestrel Freight", companyId: "c-Kestrel Freight", stageLabel: "Recruiter screen", closedReason: null },
      { id: "c", slug: "tidepool-senior", roleTitle: "Senior Product Designer", companyName: "Tidepool Bank", companyId: "c-Tidepool Bank", stageLabel: "Applied", closedReason: "ghosted" },
    ]);
  });
  it("leaves out a job with no title row", () => {
    expect(jobLines(FACTS, TITLES).map((l) => l.id)).toEqual(["a", "b", "c"]);
    expect(jobLines(FACTS, [])).toEqual([]);
  });
});

describe("the jobs behind a number", () => {
  it("reachedAtLeast: furthest first, then by company", () => {
    expect(reachedAtLeast(FACTS, 1).map((f) => f.job.id)).toEqual(["a", "b", "c"]);
    expect(reachedAtLeast(FACTS, 2).map((f) => f.job.id)).toEqual(["a"]);
    expect(reachedAtLeast(FACTS, 6)).toEqual([]);
    expect(reachedAtLeast(FACTS, 0)).toHaveLength(4);
  });
  it("closedFacts: only closed jobs", () => {
    expect(closedFacts(FACTS).map((f) => f.job.id)).toEqual(["c"]);
  });
  it("slowestInStage: a finished stage, a stage a job closed in, and an open one counted to now", () => {
    expect(slowestInStage(FACTS, "applied", NOW, 10).map((w) => [w.fact.job.id, w.days, w.stillHere])).toEqual([
      ["c", 41, false],
      ["b", 11, true],
      ["a", 7, false],
    ]);
    expect(slowestInStage(FACTS, "applied", NOW, 2)).toHaveLength(2);
    expect(slowestInStage(FACTS, "offer", NOW, 10)).toEqual([]);
  });
  it("lastActivity: the latest event of a company's jobs, else the day a job started", () => {
    const events = new Map([["b", day("2026-11-28")]]);
    const last = lastActivity(FACTS, events);
    expect(last.get("c-Acme Robotics")).toEqual(day("2026-11-28"));
    expect(last.get("c-Tidepool Bank")).toEqual(day("2026-10-01"));
  });
});

describe("weeks", () => {
  it("recentWeekBars: exactly the weeks asked for, ending in the week of now, Mondays as labels", () => {
    const bars = recentWeekBars(FACTS, "UTC", NOW, 8);
    expect(bars.map((b) => b.label)).toEqual(["12 Oct", "19 Oct", "26 Oct", "2 Nov", "9 Nov", "16 Nov", "23 Nov", "30 Nov"]);
    expect(bars.map((b) => b.count)).toEqual([0, 0, 0, 1, 0, 1, 0, 0]);
    expect(bars[bars.length - 1].key).toBe("2026-W49");
    expect(recentWeekBars([], "UTC", NOW, 8).every((b) => b.count === 0 && b.share === 0)).toBe(true);
  });
  it("weeklyBars: a given unit wins over the span", () => {
    expect(weeklyBars(FACTS, "UTC").unit).toBe("week");
    const months = weeklyBars(FACTS, "UTC", "month");
    expect(months.unit).toBe("month");
    expect(months.bars.map((b) => [b.label, b.count])).toEqual([["Oct 2026", 1], ["Nov 2026", 2]]);
    expect(weeklyBars(FACTS, "UTC", "week").unit).toBe("week");
  });
});
