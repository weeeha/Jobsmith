// @vitest-environment jsdom
import { afterEach, describe, expect, it } from "vitest";
import { cleanup, render, screen } from "@testing-library/react";
import { Button } from "@/components/ui/button";
import { Toggle } from "@/components/ui/toggle";

afterEach(cleanup);

// The press: a quick shrink while the pointer is down, 97% for text controls
// and 92% for icon-only ones, as in the look-and-feel draft. jsdom cannot hold
// a pointer down, so these read the classes; the motion itself is checked in
// a real browser.
describe("press motion", () => {
  it("shrinks a text button to 97% and animates scale", () => {
    render(<Button>Save</Button>);
    const cls = screen.getByRole("button", { name: "Save" }).className;
    expect(cls).toContain("active:not-aria-[haspopup]:scale-97");
    expect(cls).toMatch(/transition-\[[^\]]*scale/);
  });

  it("shrinks an icon button to 92% only, not 97%", () => {
    for (const size of ["icon", "icon-xs", "icon-sm", "icon-lg"] as const) {
      cleanup();
      render(<Button size={size} aria-label="Close" />);
      const cls = screen.getByRole("button", { name: "Close" }).className;
      expect(cls).toContain("active:not-aria-[haspopup]:scale-92");
      expect(cls).not.toContain("scale-97");
    }
  });

  it("presses a toggle, and only when motion is allowed", () => {
    render(<Toggle aria-label="Bold" />);
    const cls = screen.getByRole("button", { name: "Bold" }).className;
    expect(cls).toContain("motion-safe:active:scale-97");
    expect(cls).toMatch(/transition-\[[^\]]*scale/);
  });
});
