// @vitest-environment jsdom
import { afterEach, describe, expect, it } from "vitest";
import { cleanup, render, screen } from "@testing-library/react";
import { Button } from "@/components/ui/button";
import { Toggle } from "@/components/ui/toggle";

afterEach(cleanup);

// The press: the control moves down 1px while the pointer is down and never
// changes size. jsdom cannot hold a pointer down, so these read the classes;
// the motion itself is checked in a real browser.
describe("press motion", () => {
  it("moves a text button down 1px and animates translate, not scale", () => {
    render(<Button>Save</Button>);
    const cls = screen.getByRole("button", { name: "Save" }).className;
    expect(cls).toContain("active:not-aria-[haspopup]:translate-y-px");
    expect(cls).toMatch(/transition-\[[^\]]*translate/);
    expect(cls).not.toMatch(/scale-\d/);
  });

  it("moves an icon button the same 1px, with no resize", () => {
    for (const size of ["icon", "icon-xs", "icon-sm", "icon-lg"] as const) {
      cleanup();
      render(<Button size={size} aria-label="Close" />);
      const cls = screen.getByRole("button", { name: "Close" }).className;
      expect(cls).toContain("active:not-aria-[haspopup]:translate-y-px");
      expect(cls).not.toMatch(/scale-\d/);
    }
  });

  it("presses a toggle, and only when motion is allowed", () => {
    render(<Toggle aria-label="Bold" />);
    const cls = screen.getByRole("button", { name: "Bold" }).className;
    expect(cls).toContain("motion-safe:active:translate-y-px");
    expect(cls).not.toMatch(/scale-\d/);
  });
});
