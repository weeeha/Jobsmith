// @vitest-environment jsdom
import { describe, expect, it } from "vitest";
import { render, screen } from "@testing-library/react";
import { Banknote } from "lucide-react";

import { SectionHead, SectionTile } from "@/components/section-head";

describe("SectionHead", () => {
  it("renders the heading at its level with its id, and a decorative tile in its tone", () => {
    const { container } = render(
      <SectionHead icon={Banknote} tone="amber" id="job-pay">
        Pay
      </SectionHead>,
    );
    const heading = screen.getByRole("heading", { level: 2, name: "Pay" });
    expect(heading.id).toBe("job-pay");
    const tile = container.querySelector('[data-slot="section-tile"]')!;
    expect(tile.getAttribute("data-tone")).toBe("amber");
    expect(tile.getAttribute("aria-hidden")).toBe("true");
    expect(tile.className).toContain("tone-tile");
    expect(tile.querySelector("svg")).not.toBeNull();
  });

  it("can be an h3", () => {
    render(
      <SectionHead icon={Banknote} tone="blue" as="h3">
        Notes
      </SectionHead>,
    );
    expect(screen.getByRole("heading", { level: 3, name: "Notes" })).toBeTruthy();
  });

  it("grows the tile in the Spacious style", () => {
    const { container } = render(<SectionTile icon={Banknote} tone="green" />);
    expect(container.firstElementChild!.className).toMatch(/\bspacious:size-9\b/);
  });
});
