// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup, render, screen } from "@testing-library/react";
import { AppShell } from "@/components/app-shell";

vi.mock("next/navigation", () => ({ usePathname: () => "/board", useRouter: () => ({ push: vi.fn() }) }));
vi.mock("next-themes", () => ({ useTheme: () => ({ theme: "light", setTheme: vi.fn() }) }));
vi.mock("@/lib/offline/clear", () => ({ clearOfflineData: vi.fn() }));
vi.mock("@/components/notify/bell", () => ({ Bell: () => null }));
// The search popup loads its list through a server action; it has its own test.
vi.mock("@/components/shell/search-dialog", () => ({ SearchDialog: () => null }));
vi.mock("@/components/super-ai/account-menu", () => ({
  AccountMenu: () => <button type="button">Account menu</button>,
}));

function stubViewport(wide: boolean) {
  vi.stubGlobal("matchMedia", (query: string) => ({ matches: wide, media: query, addEventListener() {}, removeEventListener() {} }));
}

afterEach(cleanup);

function renderShell() {
  render(
    <AppShell email="a@example.test" userHash="aaaa" onSignOut={vi.fn()}>
      <p>page</p>
    </AppShell>,
  );
}

describe("AppShell account menu", () => {
  it("a phone gets exactly one account menu, in the top bar", () => {
    stubViewport(false);
    renderShell();
    const triggers = screen.getAllByRole("button", { name: "Account menu" });
    expect(triggers).toHaveLength(1);
    expect(triggers[0].closest("header")).not.toBeNull();
  });

  it("a wide screen gets exactly one, in the rail", () => {
    stubViewport(true);
    renderShell();
    const triggers = screen.getAllByRole("button", { name: "Account menu" });
    expect(triggers).toHaveLength(1);
    expect(triggers[0].closest("header")).toBeNull();
  });
});
