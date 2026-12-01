// @vitest-environment jsdom
import { describe, expect, it } from "vitest";
import { render } from "@testing-library/react";
import { BarList } from "@/components/funnel/bar-list";

describe("BarList", () => {
  it("prints the number on every bar and sets --share on a w-[var(--share)] element with bg-chart-1 on a bg-chart-grid track", () => {
    const { container } = render(
      <BarList
        rows={[
          { key: "a", label: "Saved", value: "12", share: 100 },
          { key: "b", label: "Applied", value: "5", share: 43 },
        ]}
      />,
    );
    const rows = [...container.querySelectorAll('[data-slot="bar-row"]')];
    expect(rows.map((r) => r.querySelector('[data-slot="bar-value"]')?.textContent)).toEqual(["12", "5"]);
    const bar = rows[1].querySelector<HTMLElement>('[data-slot="bar"]')!;
    expect(bar.style.getPropertyValue("--share")).toBe("43%");
    expect(bar.className).toContain("w-[var(--share)]");
    expect(bar.className).toContain("bg-chart-1");
    expect(rows[1].querySelector('[data-slot="bar-track"]')!.className).toContain("bg-chart-grid");
  });

  it("has no legend and hides leading rows on a phone when asked", () => {
    const rows = Array.from({ length: 5 }, (_, i) => ({ key: String(i), label: `W${i}`, value: String(i), share: i * 10 }));
    const { container } = render(<BarList rows={rows} phoneLimit={2} />);
    const hidden = [...container.querySelectorAll('[data-slot="bar-row"]')].map((r) => r.className.includes("max-md:hidden"));
    expect(hidden).toEqual([true, true, true, false, false]);
    expect(container.querySelector("[data-slot=legend]")).toBeNull();
  });
});
