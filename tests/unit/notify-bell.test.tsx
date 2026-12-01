// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { act, cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { LiveAnnouncerProvider } from "@/components/live-announcer";
import { Bell } from "@/components/notify/bell";
import type { BellState } from "@/lib/notify/bell";

const actions = vi.hoisted(() => ({ bellStateAction: vi.fn(), markReadAction: vi.fn(), markAllReadAction: vi.fn() }));
const router = vi.hoisted(() => ({ push: vi.fn(), refresh: vi.fn() }));
vi.mock("@/app/(app)/notify-actions", () => actions);
vi.mock("next/navigation", () => ({ useRouter: () => router }));
vi.mock("next/link", () => ({ default: ({ href, children, onClick, ...rest }: { href: string; children: React.ReactNode; onClick?: () => void }) => <a href={href} onClick={(e) => { e.preventDefault(); onClick?.(); }} {...rest}>{children}</a> }));

const entry = (id: string, read = false) => ({ id, title: `5 new roles at 3 companies ${id}`, body: "Designer · Northwind", href: "/feed", read, createdAt: "2026-12-01T10:00:00.000Z" });
const state = (unread: number, items = [entry("a"), entry("b", true)]): BellState => ({ unread, items });

beforeEach(() => {
  vi.clearAllMocks();
  actions.bellStateAction.mockResolvedValue(state(3));
});
afterEach(() => {
  cleanup();
  vi.useRealTimers();
});

const show = () =>
  render(
    <LiveAnnouncerProvider>
      <Bell />
    </LiveAnnouncerProvider>,
  );

describe("Bell", () => {
  it("shows the unread count with the label 'Notifications, 3 unread'", async () => {
    show();
    expect(await screen.findByRole("button", { name: "Notifications, 3 unread" })).toBeTruthy();
    expect(screen.getByText("3")).toBeTruthy();
  });

  it("opens a popover with the entries", async () => {
    show();
    fireEvent.click(await screen.findByRole("button", { name: "Notifications, 3 unread" }));
    expect(await screen.findByText("5 new roles at 3 companies a")).toBeTruthy();
    expect(screen.getByText("5 new roles at 3 companies b")).toBeTruthy();
  });

  it("clicking an entry marks it read and goes to its href", async () => {
    actions.markReadAction.mockResolvedValue(state(2));
    show();
    fireEvent.click(await screen.findByRole("button", { name: "Notifications, 3 unread" }));
    fireEvent.click(await screen.findByRole("link", { name: /5 new roles at 3 companies a/ }));
    await waitFor(() => expect(actions.markReadAction).toHaveBeenCalledWith("a"));
    await waitFor(() => expect(router.push).toHaveBeenCalledWith("/feed"));
    await waitFor(() => expect(screen.getByRole("button", { name: "Notifications, 2 unread" })).toBeTruthy());
  });

  it("'Mark all read' marks every entry read, clears the count and announces it", async () => {
    actions.markAllReadAction.mockResolvedValue(state(0, [entry("a", true), entry("b", true)]));
    show();
    fireEvent.click(await screen.findByRole("button", { name: "Notifications, 3 unread" }));
    fireEvent.click(await screen.findByRole("button", { name: "Mark all read" }));
    await waitFor(() => expect(screen.getByRole("button", { name: "Notifications" })).toBeTruthy());
    await waitFor(() => expect(screen.getByRole("status").textContent).toBe("All notifications marked read."));
  });

  it("the count text is 9+ above nine", async () => {
    actions.bellStateAction.mockResolvedValue(state(14));
    show();
    expect(await screen.findByText("9+")).toBeTruthy();
    expect(screen.getByRole("button", { name: "Notifications, 14 unread" })).toBeTruthy();
  });

  it("refreshes on mount, on window focus and every 60 seconds while the tab is visible, and not while hidden", async () => {
    vi.useFakeTimers();
    show();
    await act(async () => {});
    expect(actions.bellStateAction).toHaveBeenCalledTimes(1);
    act(() => void window.dispatchEvent(new Event("focus")));
    expect(actions.bellStateAction).toHaveBeenCalledTimes(2);
    await act(async () => void vi.advanceTimersByTime(60_000));
    expect(actions.bellStateAction).toHaveBeenCalledTimes(3);
    Object.defineProperty(document, "visibilityState", { configurable: true, get: () => "hidden" });
    await act(async () => void vi.advanceTimersByTime(120_000));
    expect(actions.bellStateAction).toHaveBeenCalledTimes(3);
    Object.defineProperty(document, "visibilityState", { configurable: true, get: () => "visible" });
    await act(async () => void vi.advanceTimersByTime(60_000));
    expect(actions.bellStateAction).toHaveBeenCalledTimes(4);
  });
});
