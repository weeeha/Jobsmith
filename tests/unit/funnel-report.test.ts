import { describe, expect, it } from "vitest";
import { buildFunnelReport } from "@/lib/funnel/report";
import { buildFunnelInput } from "../fixtures/funnel/search";

describe("buildFunnelReport", () => {
  it("on the fixture returns tiles 12, 10, 6, 1 and a response rate of '7 of 9'", () => {
    const report = buildFunnelReport(buildFunnelInput("all"));
    expect(report.tiles).toMatchObject({ jobs: 12, applied: 10, interviews: 6, offers: 1 });
    expect(report.tiles.responseRate.label).toBe("7 of 9");
    expect(report.window).toBe("all");
    expect(report.debriefs).toBeNull();
  });

  it("carries the reach conversions, response, splits and closes of the fixture", () => {
    const report = buildFunnelReport(buildFunnelInput("all"));
    expect(report.reached.map((r) => r.reached)).toEqual([12, 10, 6, 5, 2, 1, 1, 1]);
    expect(report.reached.slice(1).map((r) => r.conversion!.label)).toEqual(["83%", "60%", "5 of 6", "2 of 5", "1 of 2", "1 of 1", "1 of 1"]);
    expect(report.response).toMatchObject({ responded: 7, noResponse: 2, waiting: 1, medianDays: 7, medianCount: 7 });
    expect(report.weekly.bars).toHaveLength(9);
    expect(report.responseBySource).toHaveLength(3);
    expect(report.responseByCv.map((r) => r.rate.label)).toEqual(["3 of 3", "4 of 6"]);
    expect(report.closes).toHaveLength(5);
    expect(report.companies[0].name).toBe("Northwind Traders");
  });

  it("an empty cohort returns zero tiles and empty lists, not an error", () => {
    const input = { ...buildFunnelInput("search", "2026-12-01") };
    const report = buildFunnelReport(input);
    expect(report.tiles).toMatchObject({ jobs: 0, applied: 0, interviews: 0, offers: 0 });
    expect(report.tiles.responseRate.label).toBe("0 of 0");
    expect(report.reached.map((r) => r.reached)).toEqual([0, 0, 0, 0, 0, 0, 0, 0]);
    expect(report.weekly.bars).toEqual([]);
    expect(report.responseBySource).toEqual([]);
    expect(report.responseByCv).toEqual([]);
    expect(report.closes).toEqual([]);
    expect(report.companies).toEqual([]);
    expect(report.response).toMatchObject({ responded: 0, noResponse: 0, waiting: 0, medianDays: null });
  });

  it("the window changes the numbers: a search start of 1 Oct keeps the five jobs that started on or after it", () => {
    expect(buildFunnelReport(buildFunnelInput("all")).tiles.jobs).toBe(12);
    const late = buildFunnelReport(buildFunnelInput("search", "2026-10-01"));
    expect(late.tiles.jobs).toBe(5);
    expect(late.searchStartedOn).toBe("2026-10-01");
  });
});
