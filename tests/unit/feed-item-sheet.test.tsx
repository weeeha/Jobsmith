// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { ItemSheet } from "@/components/feed/item-sheet";
import type { ItemDetail } from "@/lib/feed/detail";
import { hardFilters } from "@/lib/fit/hard-filters";
import { toStoredFit } from "@/lib/fit/stored";
import { DEFAULT_PREFERENCES } from "@/lib/preferences/schema";

const actions = vi.hoisted(() => ({ openItemAction: vi.fn(), scoreThisJobAction: vi.fn() }));
const router = vi.hoisted(() => ({ push: vi.fn(), refresh: vi.fn() }));
vi.mock("@/app/(app)/feed/actions", () => actions);
vi.mock("next/navigation", () => ({ useRouter: () => router }));
vi.mock("next/link", () => ({ default: ({ href, children, ...rest }: { href: string; children: React.ReactNode }) => <a href={href} {...rest}>{children}</a> }));
vi.mock("sonner", () => ({ toast: Object.assign(vi.fn(), { error: vi.fn() }) }));

beforeEach(() => {
  vi.clearAllMocks();
  actions.openItemAction.mockResolvedValue({ ok: true, message: "", data: { queued: false } });
});
afterEach(cleanup);

const detail = (over: Partial<ItemDetail> = {}): ItemDetail => ({
  item: {
    id: "11111111-1111-4111-8111-111111111111",
    companyName: "Northwind Traders",
    roleTitle: "Product Designer",
    location: "Berlin",
    workMode: "hybrid",
    postedAt: null,
    state: "new",
    url: "https://boards.greenhouse.io/northwind/jobs/1",
    attribution: null,
    fitStatus: "none",
    filterPass: true,
  },
  bodyMd: "## About\n\nBuild things.\n\n<script>alert(1)</script><img src=x onerror=alert(1)>",
  hardFilters: hardFilters({ roleTitle: "Product Designer", location: "Berlin", workMode: "hybrid", compMin: null, compMax: null, compCurrency: null }, DEFAULT_PREFERENCES),
  fit: { view: "unscored", fit: null, band: null, message: null, canScore: true },
  sourceLabel: "Northwind Traders",
  attribution: null,
  originalUrl: "https://boards.greenhouse.io/northwind/jobs/1",
  closedDuplicate: null,
  onBoard: null,
  ...over,
});

describe("ItemSheet", () => {
  it("renders the body through the sanitized markdown renderer, raw HTML off", async () => {
    render(<ItemSheet detail={detail()} closeHref="/feed" />);
    expect(await screen.findByText("Build things.")).toBeTruthy();
    expect(document.querySelector("script")).toBeNull();
    expect(document.querySelector("img")).toBeNull();
  });

  it("Open original is a link with rel 'noopener noreferrer nofollow'", async () => {
    render(<ItemSheet detail={detail()} closeHref="/feed" />);
    const link = await screen.findByRole("link", { name: "Open original" });
    expect(link.getAttribute("rel")).toBe("noopener noreferrer nofollow");
    expect(link.getAttribute("href")).toBe("https://boards.greenhouse.io/northwind/jobs/1");
    expect(link.getAttribute("target")).toBe("_blank");
  });

  it("shows the filter checks and the title as plain text", async () => {
    render(<ItemSheet detail={detail({ item: { ...detail().item, roleTitle: "<b>Designer</b>" } })} closeHref="/feed" />);
    expect(await screen.findByText("<b>Designer</b>")).toBeTruthy();
    expect(screen.getByText("Your filters")).toBeTruthy();
  });

  it("opening calls the action once and refreshes", async () => {
    render(<ItemSheet detail={detail()} closeHref="/feed" />);
    await waitFor(() => expect(actions.openItemAction).toHaveBeenCalledWith("11111111-1111-4111-8111-111111111111"));
    await waitFor(() => expect(router.refresh).toHaveBeenCalled());
    expect(actions.openItemAction).toHaveBeenCalledTimes(1);
  });

  it("an unscored item offers 'Score this job', which calls the action", async () => {
    actions.scoreThisJobAction.mockResolvedValue({ ok: true, message: "", data: { status: "done", reason: null } });
    render(<ItemSheet detail={detail()} closeHref="/feed" />);
    fireEvent.click(await screen.findByRole("button", { name: "Score this job" }));
    await waitFor(() => expect(actions.scoreThisJobAction).toHaveBeenCalled());
  });

  // axe "landmark-unique": the sheet used to wrap the scored Fit card, itself a region named
  // "Fit", in a second region named "Fit".
  it("a scored item has exactly one region named Fit", async () => {
    const fit = toStoredFit({ score: 82, summary: "Good match.", pros: ["Scope"], cons: ["Onsite"] }, "fake-extractor", new Date("2026-10-15T09:00:00.000Z"));
    render(<ItemSheet detail={detail({ fit: { view: "scored", fit, band: "good", message: null, canScore: false } })} closeHref="/feed" />);
    expect(await screen.findByText("Good match.")).toBeTruthy();
    expect(screen.getAllByRole("region", { name: "Fit" })).toHaveLength(1);
  });

  it("an unscored item still has a region named Fit", async () => {
    render(<ItemSheet detail={detail()} closeHref="/feed" />);
    expect(await screen.findAllByRole("region", { name: "Fit" })).toHaveLength(1);
  });

  it("a capped item says scoring resumes tomorrow and has no button", async () => {
    render(<ItemSheet detail={detail({ fit: { view: "capped", fit: null, band: null, message: "Scoring resumes tomorrow.", canScore: false } })} closeHref="/feed" />);
    expect(await screen.findByText("Scoring resumes tomorrow.")).toBeTruthy();
    expect(screen.queryByRole("button", { name: "Score this job" })).toBeNull();
  });

  it("shows 'On your board' and 'You had this job before' with job links", async () => {
    render(<ItemSheet detail={detail({ onBoard: { slug: "a-job" }, closedDuplicate: { slug: "old-job" } })} closeHref="/feed" />);
    expect(await screen.findByText("On your board")).toBeTruthy();
    expect(screen.getByText("You had this job before")).toBeTruthy();
    const hrefs = screen.getAllByRole("link", { name: "Open it" }).map((a) => a.getAttribute("href"));
    expect(hrefs).toEqual(["/jobs/a-job", "/jobs/old-job"]);
  });

  it("shows the preset attribution", async () => {
    render(<ItemSheet detail={detail({ attribution: "Remotive" })} closeHref="/feed" />);
    expect(await screen.findByText(/via Remotive/)).toBeTruthy();
  });

  it("closing goes to the close link, which has no ?item", async () => {
    render(<ItemSheet detail={detail()} closeHref="/feed?group=source" />);
    fireEvent.click(await screen.findByRole("button", { name: "Close" }));
    await waitFor(() => expect(router.push).toHaveBeenCalledWith("/feed?group=source", { scroll: false }));
  });
});
