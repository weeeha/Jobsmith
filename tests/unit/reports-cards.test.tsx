// @vitest-environment jsdom
import { describe, expect, it } from "vitest";
import { render } from "@testing-library/react";
import { ReportCards } from "@/components/reports/cards";
import { recentWeekBars } from "@/lib/funnel/weekly";
import { REPORT_IDS, REPORT_TITLES } from "@/lib/reports/ids";
import { buildFunnelFacts } from "../fixtures/funnel/facts";

function cards(only?: number[]) {
  const { report, facts, timeZone, now } = buildFunnelFacts("all", only);
  return render(<ReportCards report={report} recent={recentWeekBars(facts, timeZone, now, 8)} />).container;
}

describe("ReportCards", () => {
  it("shows the six cards in order, each named by its title and linked to its report with the window", () => {
    const found = [...cards().querySelectorAll('[data-slot="report-card"]')];
    expect(found.map((card) => card.getAttribute("aria-label"))).toEqual(REPORT_IDS.map((id) => REPORT_TITLES[id]));
    expect(found.map((card) => card.querySelectorAll("a").length)).toEqual([1, 1, 1, 1, 1, 1]);
    expect(found.map((card) => card.querySelector("a")!.getAttribute("href"))).toEqual(REPORT_IDS.map((id) => `/reports/${id}?window=all`));
    expect(found.map((card) => card.querySelector("h2 a")!.textContent)).toEqual(REPORT_IDS.map((id) => REPORT_TITLES[id]));
  });

  it("leads each card with a finding from the fixture's numbers", () => {
    const text = cards().textContent ?? "";
    expect(text).toContain("10 of 12");
    expect(text).toContain("moved from hiring manager to portfolio review, the weakest step so far");
    expect(text).toContain("2 of 5, the weakest step");
    expect(text).toContain("No weekly goal set");
    expect(text).toContain("6 of 12");
    expect(text).toContain("jobs are closed");
    expect(text).toContain("6 jobs are still open");
  });

  it("the company card lists at most four companies, most days active first, and cuts no name short", () => {
    const container = cards();
    const rows = [...container.querySelectorAll('[aria-label="By company"] tbody tr')];
    expect(rows.length).toBe(4);
    const days = rows.map((row) => Number(row.querySelector("td:last-child")!.textContent));
    expect(days).toEqual([...days].sort((a, b) => b - a));
    expect(container.querySelector(".truncate")).toBeNull();
  });

  it("a search with nothing applied never prints 0 of 0", () => {
    // J9 was dropped before applying and J10 is still saved.
    const text = cards([9, 10]).textContent ?? "";
    expect(text).not.toContain("0 of 0");
    expect(text).toContain("0 of 2");
    expect(text).toContain("applications so far");
  });
});
