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
  companySize: null,
  companyIndustry: null,
  companySummary: null,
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
  place: "berlin",
};

function show(
  over: Partial<FeedRow> = {},
  view: "review" | "saved" | "dismissed" | "expired" = "review",
  extra: { jobHref?: string | null; selected?: boolean; showCompany?: boolean } = {},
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
        showCompany={extra.showCompany}
        {...handlers}
      />
    </ul>,
  );
  return handlers;
}

describe("ItemRow", () => {
  it("leads with the company's 40px logo tile: one letter, or the image when there is one; none under a company header", () => {
    show();
    const tile = document.querySelector('[data-slot="company-logo"]') as HTMLElement;
    expect(tile.getAttribute("data-size")).toBe("md");
    expect(tile.textContent).toBe("NT");
    cleanup();
    show({ companyLogoUrl: "/api/assets/a1" });
    expect(document.querySelector('[data-slot="company-logo"] img')).not.toBeNull();
    cleanup();
    show({}, "review", { showCompany: false });
    expect(document.querySelector('[data-slot="company-logo"]')).toBeNull();
  });

  it("is a card named by its role, with the company, facts, pay and chips", () => {
    show();
    expect(screen.getByRole("article", { name: "Product Designer at Northwind Traders" })).toBeTruthy();
    expect(screen.getByRole("link", { name: "Product Designer at Northwind Traders" }).getAttribute("href")).toBe("/feed?item=i1");
    expect(screen.getByRole("link", { name: "Northwind Traders" }).getAttribute("href")).toBe("/companies?company=c1");
    expect(screen.getByText("New")).toBeTruthy();
    const facts = within(screen.getByRole("list", { name: "About this role" }));
    expect(facts.getAllByRole("listitem").map((li) => li.textContent)).toEqual(["Hybrid", "Berlin", "85,000 to 100,000 EUR", "82 Good fit"]);
  });

  it("adds the company's summary, size and industry when the company row has them, and says when pay is not listed", () => {
    show({ companySummary: "Shipping software for small ports.", companySize: "50 to 200 people", companyIndustry: "Logistics", compMin: null, compMax: null });
    // unslop-waive CPY-8 · this asserts the company line, whose middle dot is the owner's call of 2026-12-01 · a test of the shipped text, not new copy
    expect(screen.getByRole("link", { name: "Northwind Traders" }).parentElement?.textContent).toBe("Northwind Traders · Shipping software for small ports.");
    const facts = within(screen.getByRole("list", { name: "About this role" }));
    expect(facts.getByText("Pay not listed")).toBeTruthy();
    expect(facts.getByText("50 to 200 people")).toBeTruthy();
    expect(facts.getByText("Logistics")).toBeTruthy();
  });

  it("makes the whole card one target: the title link stretches over it and the company link and actions sit above", () => {
    show();
    expect(screen.getByRole("article").className).toContain("relative");
    expect(screen.getByRole("link", { name: "Product Designer at Northwind Traders" }).className).toContain("after:inset-0");
    expect(screen.getByRole("link", { name: "Northwind Traders" }).className).toContain("z-10");
    expect(screen.getByRole("group", { name: /^Actions for/ }).className).toContain("z-10");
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
