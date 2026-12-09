// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { LiveAnnouncerProvider } from "@/components/live-announcer";
import { NewRolesCardView } from "@/components/home/new-roles-card";
import type { NewRolesCard } from "@/lib/attention/new-roles";

const actions = vi.hoisted(() => ({ addToBoardAction: vi.fn(), dismissAction: vi.fn(), restoreAction: vi.fn() }));
const router = vi.hoisted(() => ({ push: vi.fn(), refresh: vi.fn() }));
vi.mock("@/app/(app)/feed/actions", () => actions);
vi.mock("next/navigation", () => ({ useRouter: () => router }));
vi.mock("next/link", () => ({ default: ({ href, children, ...rest }: { href: string; children: React.ReactNode }) => <a href={href} {...rest}>{children}</a> }));
const toast = vi.hoisted(() => Object.assign(vi.fn(), { error: vi.fn() }));
vi.mock("sonner", () => ({ toast }));

beforeEach(() => vi.clearAllMocks());
afterEach(cleanup);

const row = (id: string, over = {}) => ({
  id,
  roleTitle: `Role ${id}`,
  companyId: "c1",
  companyName: "Northwind",
  location: "Berlin",
  workMode: null,
  fitScore: null,
  band: null,
  bandWords: null,
  ...over,
});
const card = (over: Partial<NewRolesCard> = {}): NewRolesCard => ({ items: [row("a"), row("b", { fitScore: 82, band: "good", bandWords: "Good fit" })], total: 14, lastCheck: new Date("2026-12-01T09:00:00Z"), ...over });
const show = (c: NewRolesCard) =>
  render(
    <LiveAnnouncerProvider>
      <NewRolesCardView card={c} />
    </LiveAnnouncerProvider>,
  );

describe("NewRolesCardView", () => {
  it("shows 'New roles' with role, company, location, the fit chip when scored, Add to board and Dismiss", () => {
    show(card());
    expect(screen.getByRole("heading", { name: "New roles" })).toBeTruthy();
    expect(screen.getByRole("link", { name: /^Role a at / }).getAttribute("href")).toBe("/feed?item=a");
    expect(screen.getAllByText((_, el) => el?.tagName === "P" && /Northwind · Berlin/.test(el.textContent ?? ""))).toHaveLength(2);
    expect(screen.getByText("Good fit, 82")).toBeTruthy();
    expect(screen.getAllByRole("button", { name: "Add to board" })).toHaveLength(2);
    expect(screen.getAllByRole("button", { name: "Dismiss" })).toHaveLength(2);
  });

  it("the footer reads 'See all 14 new on Feed' and links to /feed", () => {
    show(card());
    expect(screen.getByRole("link", { name: "See all 14 new on Feed" }).getAttribute("href")).toBe("/feed");
  });

  it("with sources and nothing new shows 'Last checked <time>.'", () => {
    show(card({ items: [], total: 0 }));
    expect(screen.getByText(/Last checked/)).toBeTruthy();
    expect(screen.queryByRole("button", { name: "Add to board" })).toBeNull();
  });

  it("Add to board calls the action and offers 'Open it'", async () => {
    actions.addToBoardAction.mockResolvedValue({ ok: true, message: "Added to your board.", data: { slug: "job-a", kind: "created" } });
    show(card());
    fireEvent.click(screen.getAllByRole("button", { name: "Add to board" })[0]);
    await waitFor(() => expect(actions.addToBoardAction).toHaveBeenCalledWith("a"));
    await waitFor(() => expect(toast).toHaveBeenCalled());
    expect(toast.mock.calls[0][1].action.label).toBe("Open it");
    await waitFor(() => expect(screen.queryByRole("link", { name: /^Role a at / })).toBeNull());
    expect(screen.getByRole("link", { name: "See all 13 new on Feed" })).toBeTruthy();
  });

  it("Dismiss calls the action and the toast has Undo", async () => {
    actions.dismissAction.mockResolvedValue({ ok: true, message: "Dismissed.", data: {} });
    show(card());
    fireEvent.click(screen.getAllByRole("button", { name: "Dismiss" })[0]);
    await waitFor(() => expect(actions.dismissAction).toHaveBeenCalledWith("a"));
    await waitFor(() => expect(toast).toHaveBeenCalled());
    expect(toast.mock.calls[0][1].action.label).toBe("Undo");
  });
});
