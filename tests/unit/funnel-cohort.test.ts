import { describe, expect, it } from "vitest";
import { addZonedDays } from "@/lib/time/zone";
import { jobStart, resolveWindow, selectCohort, windowBounds } from "@/lib/funnel/cohort";
import { makeConversion } from "@/lib/funnel/types";
import type { FunnelJobRow, FunnelStageRow } from "@/lib/funnel/types";
import { buildFunnelInput, FUNNEL_NOW } from "../fixtures/funnel/search";

const job = (over: Partial<FunnelJobRow> = {}): FunnelJobRow => ({
  id: "x", companyId: "c", companyName: "Co", source: "manual", createdAt: new Date("2026-10-01T00:00:00Z"),
  status: "active", closedReason: null, closedAt: null, closedStageId: null, currentStageId: null, ...over,
});
const stage = (over: Partial<FunnelStageRow> = {}): FunnelStageRow => ({
  id: "s", opportunityId: "x", kind: "saved", position: 0, status: "upcoming", enteredAt: null, completedAt: null, ...over,
});

describe("makeConversion", () => {
  it("gives a percent at a denominator of 10 and 'n of d' below it", () => {
    expect(makeConversion(10, 12).label).toBe("83%");
    expect(makeConversion(6, 10).label).toBe("60%");
    expect(makeConversion(5, 6).label).toBe("5 of 6");
    expect(makeConversion(0, 0).label).toBe("0 of 0");
  });
});

describe("resolveWindow", () => {
  it("defaults to search when the date is set and to 90d otherwise; an unknown value falls back to the default", () => {
    expect(resolveWindow(undefined, "2026-09-01")).toBe("search");
    expect(resolveWindow(undefined, null)).toBe("90d");
    expect(resolveWindow("nonsense", "2026-09-01")).toBe("search");
    expect(resolveWindow(["all", "90d"], null)).toBe("90d");
    expect(resolveWindow("all", "2026-09-01")).toBe("all");
    expect(resolveWindow("90d", "2026-09-01")).toBe("90d");
    expect(resolveWindow("search", null)).toBe("90d");
  });
});

describe("windowBounds", () => {
  it("uses day boundaries in the profile zone: Toronto's 90d start is local midnight, not UTC midnight", () => {
    const { from, to } = windowBounds("90d", FUNNEL_NOW, "America/Toronto", null);
    expect(from).toEqual(addZonedDays(FUNNEL_NOW, -90, "America/Toronto", 0));
    expect(from?.toISOString()).toBe("2026-08-22T04:00:00.000Z");
    expect(to).toEqual(FUNNEL_NOW);
  });
  it("starts search at local midnight of the start date, and all has no start", () => {
    expect(windowBounds("search", FUNNEL_NOW, "America/Toronto", "2026-09-01").from?.toISOString()).toBe("2026-09-01T04:00:00.000Z");
    expect(windowBounds("all", FUNNEL_NOW, "UTC", null).from).toBeNull();
  });
});

describe("jobStart", () => {
  it("uses the earliest entered_at, so an imported job keeps its own date, and created_at when no stage was entered", () => {
    const imported = job({ createdAt: new Date("2026-11-10T00:00:00Z") });
    const stages = [
      stage({ id: "a", enteredAt: new Date("2026-08-02T00:00:00Z") }),
      stage({ id: "b", position: 1, enteredAt: new Date("2026-08-01T00:00:00Z") }),
      stage({ id: "c", position: 2 }),
    ];
    expect(jobStart(imported, stages)).toEqual(new Date("2026-08-01T00:00:00Z"));
    expect(jobStart(imported, [stage()])).toEqual(imported.createdAt);
  });
});

describe("selectCohort", () => {
  it("keeps all twelve jobs in the all window", () => {
    expect(selectCohort(buildFunnelInput("all")).map((f) => f.job.id)).toEqual(
      ["j1", "j2", "j3", "j4", "j5", "j6", "j7", "j8", "j9", "j10", "j11", "j12"],
    );
  });
  it("the window toggle changes the cohort: a search start of 2026-10-01 keeps J8 to J12 only", () => {
    const facts = selectCohort(buildFunnelInput("search", "2026-10-01"));
    expect(facts.map((f) => f.job.id)).toEqual(["j8", "j9", "j10", "j11", "j12"]);
  });
  it("90d from 2026-11-20 starts on 2026-08-22 and keeps the whole fixture", () => {
    expect(selectCohort(buildFunnelInput("90d"))).toHaveLength(12);
  });
  it("sorts each job's stages by position", () => {
    const input = buildFunnelInput("all");
    input.stages.reverse();
    const [first] = selectCohort(input);
    expect(first.stages.map((s) => s.position)).toEqual([0, 1, 2, 3, 4, 5, 6]);
  });
});
