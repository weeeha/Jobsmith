// @vitest-environment jsdom
import { describe, expect, it } from "vitest";
import { render } from "@testing-library/react";
import { ReportTable } from "@/components/reports/report-table";

describe("ReportTable", () => {
  const view = () =>
    render(
      <ReportTable
        label="Replies by CV"
        columns={[
          { id: "cv", header: "CV" },
          { id: "applied", header: "Applied", align: "right" },
          { id: "note", header: "Note", phone: false },
        ]}
        rows={[
          { key: "a", cells: ["With a CV", 3, "Sent"] },
          { key: "b", cells: ["Without", 7, "None"] },
        ]}
      />,
    ).container;

  it("is a named table whose first cell in each row is the row header", () => {
    const table = view().querySelector("table")!;
    expect(table.getAttribute("aria-label")).toBe("Replies by CV");
    expect([...table.querySelectorAll("thead th")].map((th) => [th.getAttribute("scope"), th.textContent])).toEqual([
      ["col", "CV"],
      ["col", "Applied"],
      ["col", "Note"],
    ]);
    expect([...table.querySelectorAll('tbody th[scope="row"]')].map((th) => th.textContent)).toEqual(["With a CV", "Without"]);
    expect([...table.querySelectorAll("tbody tr")].map((row) => row.querySelectorAll("td").length)).toEqual([2, 2]);
  });

  it("right-aligns number columns with tabular figures and drops phone: false columns below md", () => {
    const table = view().querySelector("table")!;
    const [, applied, note] = [...table.querySelectorAll("thead th")];
    expect(applied.className).toContain("text-right");
    expect(note.className).toContain("max-md:hidden");
    const cells = [...table.querySelectorAll("tbody tr:first-child td")];
    expect(cells[0].className).toContain("text-right");
    expect(cells[0].className).toContain("tabular-nums");
    expect(cells[1].className).toContain("max-md:hidden");
  });
});
