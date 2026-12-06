// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import { ItemRow, rowActions } from "@/components/feed/item-row";
import type { FeedRow } from "@/lib/feed/list";

vi.mock("next/link", () => ({ default: ({ href, children, ...rest }: { href: string; children: React.ReactNode }) => <a href={href} {...rest}>{children}</a> }));
afterEach(cleanup);

const item: FeedRow = {
  id: "i1",
  sourceId: "s1",
  companyId: "c1",
  sourceKind: "company",
  companyName: "Northwind Traders",
  companyLogoUrl: null,
  roleTitle: "Product Designer",
  location: "Berlin",
  workMode: "hybrid",
  compMin: 85000,
  compMax: 100000,
  compCurrency: "EUR",
  postedAt: null,
  firstSeenAt: new Date("2026-12-01T10:00:00Z"),
  state: "new",
  isNew: true,
  changed: false,
  fitScore: 82,
  fitStatus: "done",
  band: "good",
  bandWords: "Good fit",
  misses: [],
  attribution: null,
  alsoOn: 0,
  opportunityId: null,
  opportunitySlug: null,
  url: "https://boards.greenhouse.io/northwind/jobs/1",
};

function show(
  over: Partial<FeedRow> = {},
  view: "review" | "saved" | "dismissed" | "expired" = "review",
  extra: { jobHref?: string | null; selected?: boolean } = {},
) {
  const handlers = { onAdd: vi.fn(), onDismiss: vi.fn(), onRestore: vi.fn() };
  render(
    <ul>
      <ItemRow
        item={{ ...item, ...over }}
        view={view}
        openHref="/feed?item=i1"
        jobHref={extra.jobHref ?? null}
        selected={extra.selected ?? false}
        pending={false}
        {...handlers}
      />
    </ul>,
  );
  return handlers;
}

describe("ItemRow", () => {
  it("shows the company's 20px logo tile in the meta line: one letter, or the image when there is one", () => {
    show();
    const tile = document.querySelector('[data-slot="company-logo"]') as HTMLElement;
    expect(tile.getAttribute("data-size")).toBe("xs");
    expect(tile.textContent).toBe("N");
    cleanup();
    show({ companyLogoUrl: "/api/assets/a1" });
    expect(document.querySelector('[data-slot="company-logo"] img')).not.toBeNull();
  });

  it("is a card named by its role, with the company, facts, pay and chips", () => {
    show();
    expect(screen.getByRole("article", { name: "Product Designer at Northwind Traders" })).toBeTruthy();
    expect(screen.getByRole("link", { name: "Product Designer at Northwind Traders" }).getAttribute("href")).toBe("/feed?item=i1");
    // unslop-waive CPY-8 · this asserts the card's meta line, whose middle dots are the owner's call of 2026-12-01 · a test of the shipped text, not new copy
    // The text sits in the span beside the logo tile; the tile's letter is hidden from assistive tech.
    expect(screen.getByText(/Northwind Traders/).parentElement?.textContent).toBe("Northwind Traders · Berlin · Hybrid · 85,000 to 100,000 EUR");
    expect(screen.getByText("New")).toBeTruthy();
    expect(within(screen.getByRole("list", { name: "Notes" })).getByText("82 Good fit")).toBeTruthy();
  });

  it("shows Not scored when there is no score, and Scoring while one is pending", () => {
    show({ fitScore: null, band: null, bandWords: null, fitStatus: "none" });
    expect(screen.getByText("Not scored")).toBeTruthy();
    cleanup();
    show({ fitScore: null, band: null, bandWords: null, fitStatus: "pending" });
    expect(screen.getByText("Scoring")).toBeTruthy();
  });

  it("names its actions after the role, in a group, plus a More menu for touch screens", () => {
    show();
    const group = screen.getByRole("group", { name: "Actions for Product Designer at Northwind Traders" });
    expect(within(group).getByRole("button", { name: "Add to board: Product Designer at Northwind Traders" })).toBeTruthy();
    expect(within(group).getByRole("button", { name: "Dismiss Product Designer at Northwind Traders" })).toBeTruthy();
    expect(screen.getByRole("button", { name: "More actions for Product Designer at Northwind Traders" })).toBeTruthy();
  });

  it("the role link and the action buttons are siblings, never nested", () => {
    show();
    const link = screen.getByRole("link", { name: "Product Designer at Northwind Traders" });
    expect(link.querySelector("button, a")).toBeNull();
    for (const button of within(screen.getByRole("group")).getAllByRole("button")) expect(button.closest("a")).toBeNull();
  });

  it("calls the handlers with the item", () => {
    const h = show();
    fireEvent.click(screen.getByRole("button", { name: /^Add to board/ }));
    fireEvent.click(screen.getByRole("button", { name: /^Dismiss/ }));
    expect(h.onAdd).toHaveBeenCalledWith(expect.objectContaining({ id: "i1" }));
    expect(h.onDismiss).toHaveBeenCalledWith(expect.objectContaining({ id: "i1" }));
  });

  it("marks the open role selected", () => {
    show({}, "review", { selected: true });
    expect(screen.getByRole("article").hasAttribute("data-selected")).toBe(true);
  });

  it("the Dismissed view shows Restore only", () => {
    const h = show({ state: "dismissed", isNew: false }, "dismissed");
    expect(screen.queryByRole("button", { name: /^Add to board/ })).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: /^Restore/ }));
    expect(h.onRestore).toHaveBeenCalled();
  });

  it("a saved item says On your board and links to its job", () => {
    show({ state: "saved", isNew: false, opportunityId: "o1", opportunitySlug: "a-job" }, "saved", { jobHref: "/jobs/a-job" });
    expect(screen.getByText("On your board")).toBeTruthy();
    expect(screen.getByRole("link", { name: "Open job Product Designer at Northwind Traders" }).getAttribute("href")).toBe("/jobs/a-job");
    expect(screen.queryByRole("button", { name: /^Dismiss/ })).toBeNull();
  });

  it("an expired item has no actions and no More menu", () => {
    show({ state: "expired", isNew: false }, "expired");
    expect(screen.queryByRole("group")).toBeNull();
    expect(screen.queryByRole("button", { name: /^More actions/ })).toBeNull();
  });
});

describe("rowActions", () => {
  const handlers = { onAdd: () => {}, onDismiss: () => {}, onRestore: () => {} };
  it("offers each view its own actions", () => {
    expect(rowActions(item, "review", handlers, null).map((a) => a.key)).toEqual(["add", "dismiss"]);
    expect(rowActions({ ...item, state: "saved" }, "saved", handlers, null)).toEqual([]);
    expect(rowActions({ ...item, state: "dismissed" }, "dismissed", handlers, null).map((a) => a.key)).toEqual(["restore"]);
    expect(rowActions({ ...item, state: "expired" }, "expired", handlers, null)).toEqual([]);
  });
});
