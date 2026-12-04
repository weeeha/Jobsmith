// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { LiveAnnouncerProvider } from "@/components/live-announcer";
import { FeedHeader, newLine } from "@/components/feed/feed-header";
import { DEFAULT_FEED_QUERY } from "@/lib/feed/query";

const actions = vi.hoisted(() => ({ markAllSeenAction: vi.fn() }));
const router = vi.hoisted(() => ({ push: vi.fn(), refresh: vi.fn() }));
vi.mock("@/app/(app)/feed/actions", () => actions);
vi.mock("next/navigation", () => ({ useRouter: () => router }));

beforeEach(() => vi.clearAllMocks());
afterEach(cleanup);

const counts = { review: 7, saved: 2, dismissed: 1, expired: 0 };

function show(over: Partial<Parameters<typeof FeedHeader>[0]> = {}) {
  return render(
    <LiveAnnouncerProvider>
      <FeedHeader query={DEFAULT_FEED_QUERY} counts={counts} newCount={3} hasSources {...over} />
    </LiveAnnouncerProvider>,
  );
}

describe("FeedHeader", () => {
  it("names the page and says how many roles are new", () => {
    show();
    expect(screen.getByRole("heading", { level: 1, name: "Feed" })).toBeTruthy();
    expect(screen.getByText("3 new roles to review.")).toBeTruthy();
  });

  it("has a tab per view with its count in the name, the current one selected", () => {
    show();
    const tabs = screen.getAllByRole("tab");
    expect(tabs.map((t) => t.getAttribute("aria-label"))).toEqual(["To review, 7", "Saved, 2", "Dismissed, 1", "Expired, 0"]);
    expect(tabs[0].getAttribute("aria-selected")).toBe("true");
  });

  it("a tab goes to its view and drops the open item", () => {
    show({ query: { ...DEFAULT_FEED_QUERY, item: "11111111-1111-4111-8111-111111111111" } });
    fireEvent.click(screen.getByRole("tab", { name: "Saved, 2" }));
    expect(router.push).toHaveBeenCalledWith("/feed?view=saved", { scroll: false });
  });

  it("Mark all seen shows while roles are new and calls the action", async () => {
    actions.markAllSeenAction.mockResolvedValue({ ok: true, message: "Marked 3 roles seen.", data: { count: 3 } });
    show();
    fireEvent.click(screen.getByRole("button", { name: "Mark all seen" }));
    await waitFor(() => expect(actions.markAllSeenAction).toHaveBeenCalled());
    cleanup();
    show({ newCount: 0 });
    expect(screen.queryByRole("button", { name: "Mark all seen" })).toBeNull();
    expect(screen.getByText("All caught up.")).toBeTruthy();
  });

  it("with no sources shows only the title", () => {
    show({ hasSources: false });
    expect(screen.queryByRole("tab")).toBeNull();
    expect(screen.queryByText(/new roles/)).toBeNull();
  });

  it("newLine counts one role and many", () => {
    expect(newLine(1)).toBe("1 new role to review.");
    expect(newLine(4)).toBe("4 new roles to review.");
  });
});
