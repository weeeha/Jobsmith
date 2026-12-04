// @vitest-environment jsdom
import { describe, expect, it } from "vitest";
import { render } from "@testing-library/react";
import { WindowToggle } from "@/components/funnel/window-toggle";

describe("WindowToggle", () => {
  it("links to ?window=search, 90d and all with aria-current on the active one", () => {
    const { container } = render(<WindowToggle current="90d" basePath="/reports" searchEnabled />);
    const links = [...container.querySelectorAll("a")];
    expect(links.map((a) => a.getAttribute("href"))).toEqual(["/reports?window=search", "/reports?window=90d", "/reports?window=all"]);
    expect(links.map((a) => a.getAttribute("aria-current"))).toEqual([null, "page", null]);
  });

  it("'This search' is disabled, and not a link, when no date is set", () => {
    const { container } = render(<WindowToggle current="90d" basePath="/reports" searchEnabled={false} />);
    expect(container.querySelectorAll("a")).toHaveLength(2);
    const off = container.querySelector('[aria-disabled="true"]')!;
    expect(off.textContent).toBe("This search");
    expect(off.tagName).not.toBe("A");
  });

  it("keeps the page's other address values on every link", () => {
    const { container } = render(
      <WindowToggle current="all" basePath="/reports/stages" searchEnabled query={{ stage: "panel_final", view: "table" }} />,
    );
    expect([...container.querySelectorAll("a")].map((a) => a.getAttribute("href"))).toEqual([
      "/reports/stages?window=search&stage=panel_final&view=table",
      "/reports/stages?window=90d&stage=panel_final&view=table",
      "/reports/stages?window=all&stage=panel_final&view=table",
    ]);
  });
});
