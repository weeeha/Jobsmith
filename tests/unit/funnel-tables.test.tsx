// @vitest-environment jsdom
import { readdirSync, readFileSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { render } from "@testing-library/react";
import { findViolations } from "../../scripts/check-tokens.mjs";
import { ClosesTable, CompaniesTable, StageDaysSection } from "@/components/funnel/tables";
import { buildFunnelReport } from "@/lib/funnel/report";
import { buildFunnelInput } from "../fixtures/funnel/search";

const report = buildFunnelReport(buildFunnelInput("all"));

describe("funnel tables", () => {
  it("'Too few to tell' and '1 still here' render as text in the stage-days table", () => {
    const { container } = render(<StageDaysSection rows={report.stageDays} />);
    const twin = container.querySelector('[data-slot="table-twin"]')!.textContent!;
    expect(twin).toContain("Too few to tell");
    expect(twin).toContain("1 still here");
  });

  it("tables render two-line rows on a phone width and the closes table one line per kind", () => {
    const companies = render(<CompaniesTable rows={report.companies} />).container;
    expect(companies.querySelector("div.hidden.md\\:block table")).not.toBeNull();
    const phone = companies.querySelector("ul.md\\:hidden")!;
    expect(phone.querySelectorAll("li")).toHaveLength(6);
    expect(phone.querySelector("li")!.querySelectorAll("span.block")).toHaveLength(2);

    const closes = render(<ClosesTable rows={report.closes} />).container;
    const lines = [...closes.querySelectorAll("ul.md\\:hidden li")].map((li) => li.textContent);
    expect(lines).toContain("Applied: 1 rejected, 1 ghosted");
    expect(lines).toHaveLength(report.closes.length);
  });

  it("no raw color or palette class appears in any funnel component", () => {
    const dir = path.join(process.cwd(), "components", "funnel");
    for (const name of readdirSync(dir)) {
      const violations = findViolations(path.join("components", "funnel", name), readFileSync(path.join(dir, name), "utf8"));
      expect(violations, name).toEqual([]);
    }
  });
});
