import { describe, expect, it } from "vitest";
import { appliedInWeek, isoWeekKey, monthKey, weeklyBars, weeksAtGoal, MAX_WEEKLY_BARS } from "@/lib/funnel/weekly";
import { selectCohort } from "@/lib/funnel/cohort";
import type { JobFacts, FunnelStageRow } from "@/lib/funnel/types";
import { buildFunnelInput } from "../fixtures/funnel/search";

describe("isoWeekKey", () => {
  it("follows ISO weeks in the profile zone: a week that crosses a time zone change", () => {
    // America/Toronto changed to daylight time on 2026-03-08 at 02:00 local
    expect(isoWeekKey(new Date("2026-03-08T04:30:00Z"), "America/Toronto")).toBe("2026-W10");
    expect(isoWeekKey(new Date("2026-03-09T03:30:00Z"), "America/Toronto")).toBe("2026-W10");
    expect(isoWeekKey(new Date("2026-03-09T04:30:00Z"), "America/Toronto")).toBe("2026-W11");
  });
  it("puts the first days of January in the last week of the year before when the Thursday is there", () => {
    expect(isoWeekKey(new Date("2027-01-01T12:00:00Z"), "UTC")).toBe("2026-W53");
    expect(isoWeekKey(new Date("2026-12-29T12:00:00Z"), "UTC")).toBe("2026-W53");
    expect(isoWeekKey(new Date("2025-12-29T12:00:00Z"), "UTC")).toBe("2026-W01");
  });
  it("monthKey reads the month in the zone", () => {
    expect(monthKey(new Date("2026-10-01T02:00:00Z"), "America/Toronto")).toBe("2026-09");
  });
});

function applied(day: string): JobFacts {
  const stage: FunnelStageRow = {
    id: `s-${day}`, opportunityId: day, kind: "applied", position: 1, status: "done",
    enteredAt: new Date(`${day}T12:00:00Z`), completedAt: null,
  };
  return { job: { id: day } as JobFacts["job"], stages: [stage], startedAt: stage.enteredAt!, rank: 1 };
}

describe("weeklyBars", () => {
  it("the fixture's bars are W36 3, W37 2, W38 0, W39 1, W40 1, W41 0, W42 2, W43 0, W44 1 and total 10", () => {
    const facts = selectCohort(buildFunnelInput("all"));
    const { unit, bars } = weeklyBars(facts, "UTC");
    expect(unit).toBe("week");
    expect(bars.map((b) => [b.key, b.count])).toEqual([
      ["2026-W36", 3], ["2026-W37", 2], ["2026-W38", 0], ["2026-W39", 1], ["2026-W40", 1],
      ["2026-W41", 0], ["2026-W42", 2], ["2026-W43", 0], ["2026-W44", 1],
    ]);
    expect(bars.reduce((n, b) => n + b.count, 0)).toBe(10);
    expect(bars[0].share).toBe(100);
    expect(bars[1].share).toBe(67);
    expect(bars[2].share).toBe(0);
  });

  it("more than 26 weeks of span switches to months, capped at the most recent 26 bars; share is count over the largest bar", () => {
    const days = ["2024-01-10", "2024-01-11", "2024-03-05", "2026-11-02"];
    const { unit, bars } = weeklyBars(days.map(applied), "UTC");
    expect(unit).toBe("month");
    expect(bars).toHaveLength(MAX_WEEKLY_BARS);
    expect(bars.at(-1)).toMatchObject({ key: "2026-11", label: "Nov 2026", count: 1, share: 100 });
    expect(bars[0].key).toBe("2024-10");
    expect(weeklyBars(days.map(applied), "UTC").cropped).toBe(true);
    const short = weeklyBars(["2024-01-10", "2024-01-11", "2024-03-05", "2024-09-05"].map(applied), "UTC");
    expect(short.unit).toBe("month");
    expect(short.cropped).toBe(false);
    expect(short.bars.map((b) => [b.key, b.count, b.share]).slice(0, 3)).toEqual([["2024-01", 2, 100], ["2024-02", 0, 0], ["2024-03", 1, 50]]);
  });

  it("is empty when nothing was applied", () => {
    expect(weeklyBars([], "UTC")).toEqual({ unit: "week", bars: [] });
  });
});

describe("appliedInWeek and weeksAtGoal", () => {
  const facts = () => selectCohort(buildFunnelInput("all"));

  it("lists the jobs behind each bar: the counts match and an empty week lists none", () => {
    const { bars } = weeklyBars(facts(), "America/Toronto", "week");
    for (const bar of bars) expect(appliedInWeek(facts(), "America/Toronto", bar.key)).toHaveLength(bar.count);
    expect(appliedInWeek(facts(), "America/Toronto", "2026-W36").map((f) => f.job.id)).toEqual(["j1", "j2", "j3"]);
    expect(appliedInWeek(facts(), "America/Toronto", "2026-W38")).toEqual([]);
  });

  it("counts the weeks that met the goal", () => {
    const { bars } = weeklyBars(facts(), "America/Toronto", "week");
    expect(weeksAtGoal(bars, 2)).toBe(3);
    expect(weeksAtGoal(bars, 3)).toBe(1);
    expect(weeksAtGoal(bars, 4)).toBe(0);
  });
});
