// @vitest-environment jsdom
import { describe, expect, it, vi } from "vitest";
import { render, screen } from "@testing-library/react";
import { SetupForm } from "@/app/(auth)/setup/setup-form";

vi.mock("@/app/(auth)/setup/actions", () => ({ setupAction: vi.fn() }));

const PACKS = [
  { id: "product-design", name: "Product design", description: "Design roles." },
  { id: "fixture-pack", name: "Fixture pack", description: "A fixture." },
];

describe("SetupForm role select", () => {
  it("shows 'Roles you're looking for' as a select defaulting to Product design", () => {
    const { container } = render(<SetupForm requireSetupToken={false} packs={PACKS} />);
    expect(screen.getByText("Roles you're looking for")).toBeTruthy();
    const trigger = screen.getByRole("combobox");
    expect(trigger.textContent).toContain("Product design");
    const hidden = container.querySelector<HTMLInputElement>('input[name="packId"]');
    expect(hidden?.value).toBe("product-design");
  });

  it("lists every installed pack's name", () => {
    render(<SetupForm requireSetupToken={false} packs={PACKS} />);
    const trigger = screen.getByRole("combobox");
    trigger.click();
    return screen.findAllByRole("option").then((options) => {
      expect(options.map((option) => option.textContent)).toEqual(["Product design", "Fixture pack"]);
    });
  });
});
