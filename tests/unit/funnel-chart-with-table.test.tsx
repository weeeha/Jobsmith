// @vitest-environment jsdom
import { describe, expect, it } from "vitest";
import { fireEvent, render, screen } from "@testing-library/react";
import { ChartWithTable } from "@/components/funnel/chart-with-table";

const columns = [
  { id: "label", header: "Stage", cell: (r: { id: string; label: string; n: number }) => r.label },
  { id: "n", header: "Reached", cell: (r: { id: string; label: string; n: number }) => r.n },
];
const rows = [{ id: "a", label: "Saved", n: 12 }];

describe("ChartWithTable", () => {
  it("the chart is aria-hidden and its table twin is in the DOM, sr-only until the Table toggle is pressed, which hides the chart", () => {
    const { container } = render(
      <ChartWithTable title="Reach" columns={columns} rows={rows}>
        <p>the chart</p>
      </ChartWithTable>,
    );
    const chart = container.querySelector('[data-slot="chart"]')!;
    const twin = container.querySelector('[data-slot="table-twin"]')!;
    expect(chart.getAttribute("aria-hidden")).toBe("true");
    expect(twin.textContent).toContain("Saved");
    expect(twin.className).toContain("sr-only");
    const button = screen.getByRole("button", { name: "Table for Reach" });
    expect(button.getAttribute("aria-pressed")).toBe("false");

    fireEvent.click(button);
    expect(button.getAttribute("aria-pressed")).toBe("true");
    expect(twin.className).not.toContain("sr-only");
    expect(chart.className).toContain("hidden");

    fireEvent.click(button);
    expect(chart.className).not.toContain("hidden");
    expect(twin.className).toContain("sr-only");
  });
});
