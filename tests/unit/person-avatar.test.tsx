// @vitest-environment jsdom
import { describe, expect, it } from "vitest";
import { fireEvent, render, screen } from "@testing-library/react";

import { PERSON_AVATAR_SIZES, PersonAvatar } from "@/components/person-avatar";

function circle(container: HTMLElement): HTMLElement {
  return container.querySelector('[data-slot="person-avatar"]') as HTMLElement;
}

describe("PersonAvatar", () => {
  it("shows initials, not a silhouette, when there is no photo", () => {
    const { container } = render(<PersonAvatar name="Mira Hahn" />);
    expect(circle(container).textContent).toBe("MH");
    expect(circle(container).getAttribute("data-fallback")).toBe("initials");
    expect(container.querySelector("img, svg")).toBeNull();
  });

  it("uses one initial for a one-word name", () => {
    const { container } = render(<PersonAvatar name="Priya" />);
    expect(circle(container).textContent).toBe("P");
  });

  it("is hidden from assistive tech by default and named when given a label", () => {
    const { container, rerender } = render(<PersonAvatar name="Mira Hahn" />);
    expect(circle(container).getAttribute("aria-hidden")).toBe("true");
    rerender(<PersonAvatar name="Mira Hahn" label="Mira Hahn" />);
    expect(screen.getByRole("img", { name: "Mira Hahn" })).toBeTruthy();
  });

  it("shows the photo with an empty alt, and the initials if it fails to load", () => {
    const { container } = render(<PersonAvatar name="Tomas Okafor" src="/people/tomas.jpg" />);
    const img = container.querySelector("img")!;
    expect(img.getAttribute("alt")).toBe("");
    fireEvent.error(img);
    expect(container.querySelector("img")).toBeNull();
    expect(circle(container).textContent).toBe("TO");
  });

  it("shows one initial in the 24px circle and two from 32px up", () => {
    const { container, rerender } = render(<PersonAvatar name="Mira Hahn" size="sm" />);
    expect(circle(container).textContent).toBe("M");
    rerender(<PersonAvatar name="Mira Hahn" size="md" />);
    expect(circle(container).textContent).toBe("MH");
  });

  it("is a circle at 24, 32 and 48px", () => {
    expect(Object.values(PERSON_AVATAR_SIZES).map((s) => s.px)).toEqual([24, 32, 48]);
    const { container } = render(<PersonAvatar name="Mira Hahn" size="lg" />);
    expect(circle(container).className).toContain("rounded-full");
    expect(circle(container).className).toContain("size-12");
  });
});
