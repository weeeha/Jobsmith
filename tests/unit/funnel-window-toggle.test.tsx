// @vitest-environment jsdom
import { describe, expect, it } from "vitest";
import { render } from "@testing-library/react";
import { WindowToggle } from "@/components/funnel/window-toggle";

describe("WindowToggle", () => {
  it("links to ?window=search, 90d and all with aria-current on the active one", () => {
    const { container } = render(<WindowToggle current="90d" basePath="/funnel" searchEnabled />);
    const links = [...container.querySelectorAll("a")];
    expect(links.map((a) => a.getAttribute("href"))).toEqual(["/funnel?window=search", "/funnel?window=90d", "/funnel?window=all"]);
    expect(links.map((a) => a.getAttribute("aria-current"))).toEqual([null, "page", null]);
  });

  it("'This search' is disabled, and not a link, when no date is set", () => {
    const { container } = render(<WindowToggle current="90d" basePath="/funnel" searchEnabled={false} />);
    expect(container.querySelectorAll("a")).toHaveLength(2);
    const off = container.querySelector('[aria-disabled="true"]')!;
    expect(off.textContent).toBe("This search");
    expect(off.tagName).not.toBe("A");
  });
});
