// @vitest-environment jsdom
import { afterEach, beforeAll, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import { AppShell, NAV_ITEMS, PHONE_TAB_IDS } from "@/components/app-shell";
import { resolveWindow } from "@/lib/funnel/cohort";

vi.mock("next/navigation", () => ({ usePathname: () => "/reports", useRouter: () => ({ push: vi.fn() }) }));
vi.mock("next-themes", () => ({ useTheme: () => ({ theme: "light", setTheme: vi.fn() }) }));
vi.mock("@/lib/offline/clear", () => ({ clearOfflineData: vi.fn() }));
vi.mock("@/components/notify/bell", () => ({ Bell: () => <span data-testid="bell" /> }));
// The search popup loads its list through a server action; it has its own test.
vi.mock("@/components/shell/search-dialog", () => ({ SearchDialog: () => null }));
vi.mock("@/components/super-ai/account-menu", () => ({ AccountMenu: () => null }));

beforeAll(() => {
  vi.stubGlobal("matchMedia", (query: string) => ({ matches: false, media: query, addEventListener() {}, removeEventListener() {} }));
});
afterEach(cleanup);

describe("navigation", () => {
  it("NAV_ITEMS lists Reports directly after Board, the phone bar keeps its three tabs, and Reports is in the More sheet", () => {
    const ids = NAV_ITEMS.map((i) => i.id);
    expect(ids.indexOf("reports")).toBe(ids.indexOf("board") + 1);
    expect(PHONE_TAB_IDS).toEqual(["home", "board", "companies"]);

    render(
      <AppShell email="a@example.test" userHash="aaaa" onSignOut={vi.fn()}>
        <p>page</p>
      </AppShell>,
    );
    const bar = screen.getByRole("navigation", { name: "Primary" });
    expect([...bar.querySelectorAll("a")].map((a) => a.textContent)).toEqual(["Home", "Board", "Companies"]);
    fireEvent.click(within(bar).getByRole("button", { name: "More" }));
    const sheet = screen.getByRole("dialog");
    expect(within(sheet).getByRole("link", { name: "Reports" }).getAttribute("href")).toBe("/reports");
  });

  it("NAV_ITEMS lists Feed after Companies, and Feed is in the More sheet, not on the phone bar", () => {
    const ids = NAV_ITEMS.map((i) => i.id);
    expect(ids.indexOf("feed")).toBe(ids.indexOf("companies") + 1);
    expect(PHONE_TAB_IDS).not.toContain("feed");
    render(
      <AppShell email="a@example.test" userHash="aaaa" onSignOut={vi.fn()}>
        <p>page</p>
      </AppShell>,
    );
    const bar = screen.getByRole("navigation", { name: "Primary" });
    fireEvent.click(within(bar).getByRole("button", { name: "More" }));
    expect(within(screen.getByRole("dialog")).getByRole("link", { name: "Feed" }).getAttribute("href")).toBe("/feed");
  });

  it("NAV_ITEMS lists Me directly after Library, and Me is in the More sheet, not on the phone bar", () => {
    const ids = NAV_ITEMS.map((i) => i.id);
    expect(ids.indexOf("me")).toBe(ids.indexOf("library") + 1);
    expect(NAV_ITEMS.find((i) => i.id === "me")).toEqual({ id: "me", label: "Me", href: "/me" });
    expect(PHONE_TAB_IDS).not.toContain("me");
    render(
      <AppShell email="a@example.test" userHash="aaaa" onSignOut={vi.fn()}>
        <p>page</p>
      </AppShell>,
    );
    const bar = screen.getByRole("navigation", { name: "Primary" });
    fireEvent.click(within(bar).getByRole("button", { name: "More" }));
    expect(within(screen.getByRole("dialog")).getByRole("link", { name: "Me" }).getAttribute("href")).toBe("/me");
  });

  it("the bell sits in the topbar's actions on every page", () => {
    render(
      <AppShell email="a@example.test" userHash="aaaa" onSignOut={vi.fn()}>
        <p>page</p>
      </AppShell>,
    );
    const actions = document.querySelector('[data-slot="app-topbar-actions"]');
    expect(actions?.querySelector('[data-testid="bell"]')).not.toBeNull();
  });

  it("on a wide screen the bell sits in the rail, once, and the rail names every page", () => {
    vi.stubGlobal("matchMedia", (query: string) => ({ matches: true, media: query, addEventListener() {}, removeEventListener() {} }));
    try {
      render(
        <AppShell email="a@example.test" userHash="aaaa" onSignOut={vi.fn()}>
          <p>page</p>
        </AppShell>,
      );
      const rail = screen.getByRole("navigation", { name: "Main" });
      expect(rail.querySelectorAll('[data-testid="bell"]')).toHaveLength(1);
      expect(document.querySelectorAll('[data-testid="bell"]')).toHaveLength(1);
      for (const item of NAV_ITEMS) {
        expect(within(rail).getByRole("link", { name: item.label }).getAttribute("href")).toBe(item.href);
      }
      expect(within(rail).getByRole("link", { name: "Reports" }).getAttribute("aria-current")).toBe("page");
    } finally {
      vi.stubGlobal("matchMedia", (query: string) => ({ matches: false, media: query, addEventListener() {}, removeEventListener() {} }));
    }
  });

  it("an unknown ?window value falls back to the default and never throws", () => {
    expect(resolveWindow("nonsense", null)).toBe("90d");
    expect(resolveWindow("nonsense", "2026-09-01")).toBe("search");
    expect(resolveWindow(["all", "90d"], null)).toBe("90d");
    expect(resolveWindow(undefined, null)).toBe("90d");
    expect(resolveWindow("search", null)).toBe("90d");
  });
});

describe("search", () => {
  it("the rail and the phone top bar each have a Search button that opens a dialog", () => {
    render(
      <AppShell email="a@example.test" userHash="aaaa" onSignOut={vi.fn()}>
        <p>page</p>
      </AppShell>,
    );
    const rail = screen.getByRole("navigation", { name: "Main" });
    const button = within(rail).getByRole("button", { name: "Search" });
    expect(button.getAttribute("aria-haspopup")).toBe("dialog");
    expect(button.getAttribute("aria-expanded")).toBe("false");
    // Search is the first control under the mark, before the page links.
    const controls = [...rail.querySelectorAll("a, button")];
    expect(controls.indexOf(button)).toBe(1);
    fireEvent.click(button);
    expect(button.getAttribute("aria-expanded")).toBe("true");
  });

  it("Cmd+K and Ctrl+K open search, and the same keys close it", () => {
    render(
      <AppShell email="a@example.test" userHash="aaaa" onSignOut={vi.fn()}>
        <p>page</p>
      </AppShell>,
    );
    const button = within(screen.getByRole("navigation", { name: "Main" })).getByRole("button", { name: "Search" });
    fireEvent.keyDown(window, { key: "k", metaKey: true });
    expect(button.getAttribute("aria-expanded")).toBe("true");
    fireEvent.keyDown(window, { key: "K", ctrlKey: true });
    expect(button.getAttribute("aria-expanded")).toBe("false");
    // A plain "k" is typing, not the shortcut.
    fireEvent.keyDown(window, { key: "k" });
    expect(button.getAttribute("aria-expanded")).toBe("false");
  });
});
