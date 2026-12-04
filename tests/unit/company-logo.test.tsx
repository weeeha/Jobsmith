// @vitest-environment jsdom
import { describe, expect, it } from "vitest";
import { fireEvent, render, screen } from "@testing-library/react";

import { COMPANY_LOGO_SIZES, CompanyLogo } from "@/components/companies/company-logo";

function tile(container: HTMLElement): HTMLElement {
  return container.querySelector('[data-slot="company-logo"]') as HTMLElement;
}

describe("CompanyLogo", () => {
  it("shows the monogram of up to two words when there is no logo", () => {
    const { container } = render(<CompanyLogo name="Acme Robotics Holdings" />);
    expect(tile(container).textContent).toBe("AR");
    expect(tile(container).getAttribute("data-fallback")).toBe("monogram");
    expect(container.querySelector("img")).toBeNull();
  });

  it("is hidden from assistive tech by default and named when given a label", () => {
    const { container, rerender } = render(<CompanyLogo name="Acme Robotics" />);
    expect(tile(container).getAttribute("aria-hidden")).toBe("true");
    rerender(<CompanyLogo name="Acme Robotics" label="Acme Robotics logo" />);
    expect(screen.getByRole("img", { name: "Acme Robotics logo" })).toBeTruthy();
    expect(tile(container).getAttribute("aria-hidden")).toBeNull();
  });

  it("shows the image when given one, with an empty alt", () => {
    const { container } = render(<CompanyLogo name="Acme Robotics" src="/api/assets/acme" />);
    const img = container.querySelector("img")!;
    expect(img.getAttribute("alt")).toBe("");
    expect(tile(container).getAttribute("data-fallback")).toBeNull();
    expect(tile(container).textContent).toBe("");
  });

  it("falls back to the monogram when the image fails to load, and tries again for a new image", () => {
    const { container, rerender } = render(<CompanyLogo name="Acme Robotics" src="/api/assets/broken" />);
    fireEvent.error(container.querySelector("img")!);
    expect(container.querySelector("img")).toBeNull();
    expect(tile(container).textContent).toBe("AR");
    expect(tile(container).getAttribute("data-fallback")).toBe("monogram");
    rerender(<CompanyLogo name="Acme Robotics" src="/api/assets/acme" />);
    expect(container.querySelector("img")).not.toBeNull();
  });

  it("has the draft's four sizes, with the monogram at 12px or larger", () => {
    expect(Object.keys(COMPANY_LOGO_SIZES)).toEqual(["xs", "sm", "md", "lg"]);
    expect(Object.values(COMPANY_LOGO_SIZES).map((s) => s.px)).toEqual([20, 24, 40, 56]);
    for (const size of Object.values(COMPANY_LOGO_SIZES)) {
      expect(size.box).toMatch(/\btext-(xs|sm|base|lg)\b/);
    }
    const { container } = render(<CompanyLogo name="Acme Robotics" size="sm" />);
    expect(tile(container).className).toContain("size-6");
    expect(tile(container).className).toContain("rounded-md");
    expect(tile(container).getAttribute("data-size")).toBe("sm");
  });

  it("shows one letter at 20px, where two do not fit at 12px, and two from 24px up", () => {
    const { container, rerender } = render(<CompanyLogo name="Mountain Works" size="xs" />);
    expect(tile(container).textContent).toBe("M");
    rerender(<CompanyLogo name="Mountain Works" size="sm" />);
    expect(tile(container).textContent).toBe("MW");
  });
});
