// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { ItemRow } from "@/components/feed/item-row";
import type { FeedRow } from "@/lib/feed/list";

vi.mock("next/link", () => ({ default: ({ href, children, ...rest }: { href: string; children: React.ReactNode }) => <a href={href} {...rest}>{children}</a> }));
afterEach(cleanup);

const item: FeedRow = {
  id: "i1",
  sourceId: "s1",
  companyId: "c1",
  sourceKind: "company",
  companyName: "Northwind Traders",
  roleTitle: "Product Designer",
  location: "Berlin",
  workMode: "hybrid",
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
  url: "https://boards.greenhouse.io/northwind/jobs/1",
};

function show(over: Partial<FeedRow> = {}, view: "review" | "saved" | "dismissed" | "expired" = "review") {
  const handlers = { onAdd: vi.fn(), onDismiss: vi.fn(), onRestore: vi.fn() };
  render(
    <ul>
      <ItemRow item={{ ...item, ...over }} view={view} openHref="/feed?item=i1" pending={false} {...handlers} />
    </ul>,
  );
  return handlers;
}

describe("ItemRow", () => {
  it("shows the role, company, facts and chips, with Add to board primary and Dismiss", () => {
    show();
    expect(screen.getByRole("link", { name: "Product Designer" }).getAttribute("href")).toBe("/feed?item=i1");
    expect(screen.getByText(/Northwind Traders · Berlin · Hybrid/)).toBeTruthy();
    expect(screen.getByText("New")).toBeTruthy();
    expect(screen.getByText("Good fit")).toBeTruthy();
    expect(screen.getByRole("button", { name: "Add to board" })).toBeTruthy();
    expect(screen.getByRole("button", { name: "Dismiss" })).toBeTruthy();
  });

  it("the role link and the action buttons are siblings, never nested", () => {
    show();
    const link = screen.getByRole("link", { name: "Product Designer" });
    expect(link.querySelector("button, a")).toBeNull();
    for (const name of ["Add to board", "Dismiss"]) {
      expect(screen.getByRole("button", { name }).closest("a")).toBeNull();
    }
  });

  it("calls the handlers with the item", () => {
    const h = show();
    fireEvent.click(screen.getByRole("button", { name: "Add to board" }));
    fireEvent.click(screen.getByRole("button", { name: "Dismiss" }));
    expect(h.onAdd).toHaveBeenCalledWith(expect.objectContaining({ id: "i1" }));
    expect(h.onDismiss).toHaveBeenCalledWith(expect.objectContaining({ id: "i1" }));
  });

  it("the Dismissed view shows Restore only", () => {
    const h = show({ state: "dismissed", isNew: false }, "dismissed");
    expect(screen.queryByRole("button", { name: "Add to board" })).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: "Restore" }));
    expect(h.onRestore).toHaveBeenCalled();
  });

  it("a saved item says 'On your board'", () => {
    show({ state: "saved", isNew: false, opportunityId: "o1" }, "saved");
    expect(screen.getByText("On your board")).toBeTruthy();
    expect(screen.queryByRole("button", { name: "Dismiss" })).toBeNull();
  });
});
