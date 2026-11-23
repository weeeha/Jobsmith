// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { AccountMenu } from "@/components/super-ai/account-menu";

afterEach(cleanup);

function renderMenu(balance?: { text: string; tone: "normal" | "warning" }) {
  render(
    <AccountMenu
      user={{ name: "Riley", email: "riley@example.com" }}
      theme="light"
      onThemeChange={vi.fn()}
      onSignOut={vi.fn()}
      balance={balance}
    />,
  );
  fireEvent.click(screen.getByRole("button", { name: /Account menu/ }));
}

describe("AccountMenu balance line", () => {
  it("shows the balance and the warning tone", async () => {
    renderMenu({ text: "412 credits", tone: "normal" });
    const line = await screen.findByText("412 credits");
    expect(line.getAttribute("data-tone")).toBe("normal");
    cleanup();
    renderMenu({ text: "9 credits", tone: "warning" });
    const warn = await screen.findByText("9 credits");
    expect(warn.getAttribute("data-tone")).toBe("warning");
    expect(warn.className).toContain("text-destructive");
  });

  it("renders no balance line without the prop", async () => {
    renderMenu();
    await screen.findByText("riley@example.com");
    expect(document.querySelector('[data-slot="account-menu-balance"]')).toBeNull();
  });
});
