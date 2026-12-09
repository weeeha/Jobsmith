// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { act, cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { LiveAnnouncerProvider } from "@/components/live-announcer";
import { FeedList, mergeGroups } from "@/components/feed/feed-list";
import { DEFAULT_FEED_QUERY } from "@/lib/feed/query";
import type { FeedGroup, FeedPage, FeedRow } from "@/lib/feed/list";

const actions = vi.hoisted(() => ({
  addToBoardAction: vi.fn(),
  dismissAction: vi.fn(),
  restoreAction: vi.fn(),
  markGroupSeenAction: vi.fn(),
  markAllSeenAction: vi.fn(),
  snoozeSourceAction: vi.fn(),
  stopTrackingFromFeedAction: vi.fn(),
  loadMoreAction: vi.fn(),
}));
const router = vi.hoisted(() => ({ push: vi.fn(), refresh: vi.fn() }));
vi.mock("@/app/(app)/feed/actions", () => actions);
vi.mock("next/navigation", () => ({ useRouter: () => router }));
vi.mock("next/link", () => ({ default: ({ href, children, ...rest }: { href: string; children: React.ReactNode }) => <a href={href} {...rest}>{children}</a> }));
const toast = vi.hoisted(() => Object.assign(vi.fn(), { error: vi.fn(), success: vi.fn() }));
vi.mock("sonner", () => ({ toast }));

beforeEach(() => vi.clearAllMocks());
afterEach(cleanup);

const row = (id: string, over: Partial<FeedRow> = {}): FeedRow => ({
  id,
  sourceId: "s1",
  companyId: "c1",
  sourceKind: "company",
  companyName: "Northwind",
  companyLogoUrl: null,
  companySize: null,
  companyIndustry: null,
  companySummary: null,
  roleTitle: `Role ${id}`,
  location: null,
  workMode: null,
  compMin: null,
  compMax: null,
  compCurrency: null,
  postedAt: null,
  firstSeenAt: new Date("2026-12-01T10:00:00Z"),
  state: "new",
  isNew: true,
  changed: false,
  fitScore: null,
  fitStatus: "none",
  band: null,
  bandWords: null,
  misses: [],
  attribution: null,
  alsoOn: 0,
  opportunityId: null,
  opportunitySlug: null,
  url: "https://example.com/x",
  place: "elsewhere",
  ...over,
});
const group = (items: FeedRow[], over: Partial<FeedGroup> = {}): FeedGroup => ({
  key: "c:c1",
  kind: "company",
  label: "Northwind",
  companyId: "c1",
  logoUrl: null,
  sourceId: null,
  snoozedUntil: null,
  items,
  ...over,
});
const page = (groups: FeedGroup[], over: Partial<FeedPage> = {}): FeedPage => ({
  groups,
  sources: [],
  counts: { review: 0, saved: 0, dismissed: 0, expired: 0 },
  newCount: 0,
  total: groups.reduce((n, g) => n + g.items.length, 0),
  start: 0,
  shown: 0,
  nextCursor: null,
  threshold: 70,
  hasSources: true,
  map: null,
  ...over,
});

function show(p: FeedPage, query = DEFAULT_FEED_QUERY) {
  return render(
    <LiveAnnouncerProvider>
      <FeedList page={p} query={query} />
    </LiveAnnouncerProvider>,
  );
}

describe("FeedList", () => {
  it("a company group's header carries the company's 24px logo tile: the monogram, or the image when there is one", () => {
    const { unmount } = show(page([group([row("a")])]));
    const tile = screen.getByRole("region", { name: "Northwind, 1 role." }).querySelector('header [data-slot="company-logo"]') as HTMLElement;
    expect(tile.getAttribute("data-size")).toBe("sm");
    expect(tile.textContent).toBe("N");
    unmount();
    show(page([group([row("a")], { logoUrl: "/api/assets/a1" })]));
    expect(document.querySelector('header [data-slot="company-logo"] img')).not.toBeNull();
  });

  it("a source group's header has no logo tile", () => {
    show(page([group([row("a")], { key: "s:s1", kind: "source", label: "Remote board", companyId: null, sourceId: "s1" })]));
    expect(document.querySelector('header [data-slot="company-logo"]')).toBeNull();
  });

  it("renders groups with headers and counts", () => {
    show(page([group([row("a"), row("b")])]));
    const section = screen.getByRole("region", { name: "Northwind, 2 roles." });
    expect(within(section).getByRole("heading", { name: "Northwind" }).querySelector("a")?.getAttribute("href")).toBe("/companies?company=c1");
    expect(within(section).getByText("2")).toBeTruthy();
    expect(within(section).getAllByRole("listitem").length).toBeGreaterThanOrEqual(2);
  });

  it("a snoozed group shows 'Snoozed until'", () => {
    show(page([group([row("a")], { snoozedUntil: new Date("2026-12-10T10:00:00Z") })]));
    expect(screen.getByText(/Snoozed until/)).toBeTruthy();
  });

  it("with no sources shows the empty state and a link to Companies", () => {
    show(page([], { hasSources: false }));
    expect(screen.getByText("Track a company to see its new roles here.")).toBeTruthy();
    expect(screen.getByRole("link", { name: "Companies" }).getAttribute("href")).toBe("/companies");
  });

  it("Add to board calls the action, hides the row and offers 'Open it'", async () => {
    actions.addToBoardAction.mockResolvedValue({ ok: true, message: "Added to your board.", data: { slug: "northwind-role-a", kind: "created" } });
    show(page([group([row("a"), row("b")])]));
    fireEvent.click(screen.getAllByRole("button", { name: /^Add to board/ })[0]);
    await waitFor(() => expect(actions.addToBoardAction).toHaveBeenCalledWith("a"));
    await waitFor(() => expect(screen.queryByRole("link", { name: /^Role a at / })).toBeNull());
    const [message, options] = toast.mock.calls[0];
    expect(message).toBe("Added to your board.");
    expect(options.action.label).toBe("Open it");
    options.action.onClick();
    expect(router.push).toHaveBeenCalledWith("/jobs/northwind-role-a");
  });

  it("an item already on the board says so", async () => {
    actions.addToBoardAction.mockResolvedValue({ ok: true, message: "This job is already on your board.", data: { slug: "x", kind: "already_on_board" } });
    show(page([group([row("a")])]));
    fireEvent.click(screen.getByRole("button", { name: /^Add to board/ }));
    await waitFor(() => expect(toast).toHaveBeenCalled());
    expect(toast.mock.calls[0][0]).toBe("This job is already on your board.");
  });

  it("Dismiss shows a toast with Undo, and Undo restores the row", async () => {
    actions.dismissAction.mockResolvedValue({ ok: true, message: "Dismissed.", data: {} });
    actions.restoreAction.mockResolvedValue({ ok: true, message: "Restored.", data: {} });
    show(page([group([row("a"), row("b")])]));
    fireEvent.click(screen.getAllByRole("button", { name: /^Dismiss/ })[0]);
    await waitFor(() => expect(toast).toHaveBeenCalled());
    const [message, options] = toast.mock.calls[0];
    expect(message).toBe("Dismissed.");
    expect(options.action.label).toBe("Undo");
    expect(screen.queryByRole("link", { name: /^Role a at / })).toBeNull();
    await act(async () => options.action.onClick());
    await waitFor(() => expect(actions.restoreAction).toHaveBeenCalledWith("a"));
    await waitFor(() => expect(screen.getByRole("link", { name: /^Role a at / })).toBeTruthy());
  });

  it("a failed action shows its message and keeps the row", async () => {
    actions.dismissAction.mockResolvedValue({ ok: false, message: "Something went wrong. Nothing was changed." });
    show(page([group([row("a")])]));
    fireEvent.click(screen.getByRole("button", { name: /^Dismiss/ }));
    await waitFor(() => expect(toast.error).toHaveBeenCalledWith("Something went wrong. Nothing was changed."));
    expect(screen.getByRole("link", { name: /^Role a at / })).toBeTruthy();
  });

  it("the Dismissed view shows Restore", async () => {
    actions.restoreAction.mockResolvedValue({ ok: true, message: "Restored.", data: {} });
    show(page([group([row("a", { state: "dismissed", isNew: false })])]), { ...DEFAULT_FEED_QUERY, view: "dismissed" });
    fireEvent.click(screen.getByRole("button", { name: /^Restore/ }));
    await waitFor(() => expect(actions.restoreAction).toHaveBeenCalledWith("a"));
  });

  it("'Show more' loads the next page through the cursor and merges a split group", async () => {
    actions.loadMoreAction.mockResolvedValue(page([group([row("c")])], { nextCursor: null }));
    show(page([group([row("a"), row("b")])], { nextCursor: 2 }));
    fireEvent.click(screen.getByRole("button", { name: "Show more" }));
    await waitFor(() => expect(screen.getByRole("link", { name: /^Role c at / })).toBeTruthy());
    expect(actions.loadMoreAction).toHaveBeenCalledWith(expect.stringContaining("cursor=2"));
    expect(screen.getAllByRole("region")).toHaveLength(1);
    expect(screen.queryByRole("button", { name: "Show more" })).toBeNull();
  });

  it("an empty view says so", () => {
    show(page([]));
    expect(screen.getByText("Nothing here.")).toBeTruthy();
  });
});

describe("mergeGroups", () => {
  it("keeps one header for a group that was split across pages and ignores repeats", () => {
    const merged = mergeGroups([group([row("a")])], [group([row("a"), row("b")]), group([row("z")], { key: "c:c2", label: "Other" })]);
    expect(merged.map((g) => [g.key, g.items.map((i) => i.id)])).toEqual([["c:c1", ["a", "b"]], ["c:c2", ["z"]]]);
  });
});
