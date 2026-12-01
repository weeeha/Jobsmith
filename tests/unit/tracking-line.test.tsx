// @vitest-environment jsdom
import { describe, expect, it, vi } from "vitest";
import { render, screen } from "@testing-library/react";
import { LiveAnnouncerProvider } from "@/components/live-announcer";
import { TrackingLine } from "@/components/feed/tracking-line";
import type { TrackingView } from "@/lib/feed/tracking";

vi.mock("@/app/(app)/companies/actions", () => ({
  checkNowAction: vi.fn(),
  stopTrackingAction: vi.fn(),
  trackCompanyAction: vi.fn(),
  editLinkAction: vi.fn(),
}));

const base: TrackingView = {
  sourceId: "s1",
  reader: "Greenhouse board",
  lastCheck: new Date("2026-11-21T10:00:00Z"),
  openRoles: 42,
  matchingRoles: 3,
  health: "ok",
  healthLine: null,
  nextScanAt: new Date("2026-11-21T16:00:00Z"),
  canCheckNow: true,
  openCareersUrl: null,
};

function show(view: Partial<TrackingView> = {}) {
  return render(
    <LiveAnnouncerProvider>
      <TrackingLine companyId="c1" companyName="Northwind" view={{ ...base, ...view }} />
    </LiveAnnouncerProvider>,
  );
}

describe("TrackingLine", () => {
  it("ok: the reader, the check, the counts and the three actions", () => {
    show();
    const line = screen.getByText("Greenhouse board").closest("p")!;
    expect(line.textContent).toContain("Checked");
    expect(line.textContent).toContain("42 open");
    expect(line.textContent).toContain("3 match");
    expect(line.textContent).toContain("Working");
    for (const name of ["Check now", "Edit link", "Stop tracking"]) expect(screen.getByRole("button", { name })).toBeTruthy();
    expect((screen.getByRole("button", { name: "Check now" }) as HTMLButtonElement).disabled).toBe(false);
  });

  it("warning: says it in words", () => {
    show({ health: "warning", healthLine: "Last check failed. Trying again at 14:00." });
    expect(screen.getByText("Last check failed. Trying again at 14:00.")).toBeTruthy();
    expect(screen.getByText(/Check failed/)).toBeTruthy();
  });

  it("failing: the reason in words and the backoff time", () => {
    show({ health: "failing", healthLine: "Checks keep failing: not found. Trying again at 19:00." });
    expect(screen.getByText("Checks keep failing: not found. Trying again at 19:00.")).toBeTruthy();
  });

  it("unsupported: the message, Open careers page and Edit link, and no Check now", () => {
    show({
      health: "unsupported",
      healthLine: "This page builds its job list in the browser, which Jobsmith cannot read.",
      openCareersUrl: "https://northwind.example/careers",
      nextScanAt: null,
    });
    expect(screen.getByText("This page builds its job list in the browser, which Jobsmith cannot read.")).toBeTruthy();
    const link = screen.getByRole("link", { name: "Open careers page" });
    expect(link.getAttribute("href")).toBe("https://northwind.example/careers");
    expect(link.getAttribute("rel")).toBe("noopener noreferrer nofollow");
    expect(screen.getByRole("button", { name: "Edit link" })).toBeTruthy();
    expect(screen.queryByRole("button", { name: "Check now" })).toBeNull();
  });

  it("Check now is disabled with the words 'Checked a moment ago' when it cannot run", () => {
    show({ canCheckNow: false });
    expect((screen.getByRole("button", { name: "Check now" }) as HTMLButtonElement).disabled).toBe(true);
    expect(screen.getByText("Checked a moment ago")).toBeTruthy();
  });
});
