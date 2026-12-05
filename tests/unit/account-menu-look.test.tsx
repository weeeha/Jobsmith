// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import { AccountMenu } from "@/components/super-ai/account-menu";

afterEach(cleanup);

function openMenu(extra: Partial<React.ComponentProps<typeof AccountMenu>> = {}) {
  const handlers = { onThemeChange: vi.fn(), onDensityChange: vi.fn(), onAccentChange: vi.fn() };
  render(
    <AccountMenu
      user={{ name: "Riley", email: "riley@example.com" }}
      theme="light"
      density="compact"
      accent="black"
      onSignOut={vi.fn()}
      {...handlers}
      {...extra}
    />,
  );
  fireEvent.click(screen.getByRole("button", { name: /Account menu/ }));
  return handlers;
}

function row(slot: string) {
  const group = document.querySelector(`[data-slot="${slot}-group"]`);
  if (!group) throw new Error(`no ${slot} row`);
  return within(group as HTMLElement);
}

describe("AccountMenu appearance rows", () => {
  it("shows Theme, Style and Accent colour in the menu itself, with the current choice checked", () => {
    openMenu();
    expect(row("account-menu-theme").getByRole("menuitemradio", { name: "Light" }).getAttribute("aria-checked")).toBe("true");
    expect(row("account-menu-density").getByRole("menuitemradio", { name: "Compact" }).getAttribute("aria-checked")).toBe("true");
    expect(row("account-menu-density").getByRole("menuitemradio", { name: "Spacious" }).getAttribute("aria-checked")).toBe("false");
    expect(row("account-menu-accent").getAllByRole("menuitemradio").map((item) => item.textContent)).toEqual([
      "Black",
      "Orange",
      "Blue",
    ]);
    expect(screen.queryByText("Appearance")).toBeNull();
  });

  it("reports each pick to its own handler", () => {
    const handlers = openMenu();
    fireEvent.click(row("account-menu-density").getByRole("menuitemradio", { name: "Spacious" }));
    fireEvent.click(row("account-menu-accent").getByRole("menuitemradio", { name: "Orange" }));
    fireEvent.click(row("account-menu-theme").getByRole("menuitemradio", { name: "Dark" }));
    expect(handlers.onDensityChange).toHaveBeenCalledWith("spacious");
    expect(handlers.onAccentChange).toHaveBeenCalledWith("orange");
    expect(handlers.onThemeChange).toHaveBeenCalledWith("dark");
  });

  it("leaves out Style and Accent colour when no handler is given", () => {
    openMenu({ onDensityChange: undefined, onAccentChange: undefined });
    expect(document.querySelector('[data-slot="account-menu-theme-group"]')).not.toBeNull();
    expect(document.querySelector('[data-slot="account-menu-density-group"]')).toBeNull();
    expect(document.querySelector('[data-slot="account-menu-accent-group"]')).toBeNull();
  });
});
