// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { ItemPanel, detailHref } from "@/components/feed/item-panel";
import { DETAIL_MODE_KEY } from "@/lib/feed/detail-mode";
import { LiveAnnouncerProvider } from "@/components/live-announcer";
import type { ItemDetail } from "@/lib/feed/detail";
import { hardFilters } from "@/lib/fit/hard-filters";
import { toStoredFit } from "@/lib/fit/stored";
import { DEFAULT_PREFERENCES } from "@/lib/preferences/schema";

const actions = vi.hoisted(() => ({ openItemAction: vi.fn(), scoreThisJobAction: vi.fn(), addToBoardAction: vi.fn(), dismissAction: vi.fn() }));
const router = vi.hoisted(() => ({ push: vi.fn(), replace: vi.fn(), refresh: vi.fn() }));
vi.mock("@/app/(app)/feed/actions", () => actions);
vi.mock("next/navigation", () => ({ useRouter: () => router }));
vi.mock("next/link", () => ({ default: ({ href, children, ...rest }: { href: string; children: React.ReactNode }) => <a href={href} {...rest}>{children}</a> }));
vi.mock("sonner", () => ({ toast: Object.assign(vi.fn(), { error: vi.fn() }) }));

// jsdom has no matchMedia; useIsMobile reads window.innerWidth through it.
function stubMatchMedia() {
  window.matchMedia = ((query: string) => ({
    matches: false,
    media: query,
    onchange: null,
    addEventListener: () => {},
    removeEventListener: () => {},
    addListener: () => {},
    removeListener: () => {},
    dispatchEvent: () => false,
  })) as unknown as typeof window.matchMedia;
}

beforeEach(() => {
  vi.clearAllMocks();
  stubMatchMedia();
  window.innerWidth = 1280;
  window.localStorage.clear();
  window.sessionStorage.clear();
  actions.openItemAction.mockResolvedValue({ ok: true, message: "", data: { queued: false } });
});
afterEach(cleanup);

const detail = (over: Partial<ItemDetail> = {}): ItemDetail => ({
  companyLogoUrl: null,
  company: null,
  item: {
    id: "11111111-1111-4111-8111-111111111111",
    companyId: null,
    companyName: "Northwind Traders",
    roleTitle: "Product Designer",
    location: "Berlin",
    workMode: "hybrid",
    compMin: 85000,
    compMax: 100000,
    compCurrency: "EUR",
    postedAt: null,
    firstSeenAt: new Date("2026-11-28T09:14:00Z"),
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

function renderPanel(d: ItemDetail, closeHref = "/feed") {
  return render(
    <LiveAnnouncerProvider>
      <ItemPanel detail={d} closeHref={closeHref} position="Job 2 of 7" />
    </LiveAnnouncerProvider>,
  );
}

describe("ItemPanel", () => {
  it("renders the body through the sanitized markdown renderer, raw HTML off", async () => {
    renderPanel(detail(), "/feed");
    expect(await screen.findByText("Build things.")).toBeTruthy();
    expect(document.querySelector("script")).toBeNull();
    expect(document.querySelector("img")).toBeNull();
  });

  it("Open original is a link with rel 'noopener noreferrer nofollow'", async () => {
    renderPanel(detail(), "/feed");
    const link = await screen.findByRole("link", { name: "Open original" });
    expect(link.getAttribute("rel")).toBe("noopener noreferrer nofollow");
    expect(link.getAttribute("href")).toBe("https://boards.greenhouse.io/northwind/jobs/1");
    expect(link.getAttribute("target")).toBe("_blank");
  });

  it("shows the filter checks and the title as plain text", async () => {
    renderPanel(detail({ item: { ...detail().item, roleTitle: "<b>Designer</b>" } }), "/feed");
    expect(await screen.findByText("<b>Designer</b>")).toBeTruthy();
    expect(screen.getByText("Your filters")).toBeTruthy();
  });

  it("opening calls the action once and refreshes", async () => {
    renderPanel(detail(), "/feed");
    await waitFor(() => expect(actions.openItemAction).toHaveBeenCalledWith("11111111-1111-4111-8111-111111111111"));
    await waitFor(() => expect(router.refresh).toHaveBeenCalled());
    expect(actions.openItemAction).toHaveBeenCalledTimes(1);
  });

  it("an unscored item offers 'Score this job', which calls the action", async () => {
    actions.scoreThisJobAction.mockResolvedValue({ ok: true, message: "", data: { status: "done", reason: null } });
    renderPanel(detail(), "/feed");
    fireEvent.click(await screen.findByRole("button", { name: "Score this job" }));
    await waitFor(() => expect(actions.scoreThisJobAction).toHaveBeenCalled());
  });

  // axe "landmark-unique": the old sheet wrapped the scored Fit card, itself a region named
  // "Fit", in a second region named "Fit".
  it("a scored item has exactly one region named Fit", async () => {
    const fit = toStoredFit({ score: 82, summary: "Good match.", pros: ["Scope"], cons: ["Onsite"] }, "fake-extractor", new Date("2026-10-15T09:00:00.000Z"));
    renderPanel(detail({ fit: { view: "scored", fit, band: "good", message: null, canScore: false } }), "/feed");
    expect(await screen.findByText("Good match.")).toBeTruthy();
    expect(screen.getAllByRole("region", { name: "Fit" })).toHaveLength(1);
  });

  it("an unscored item still has a region named Fit", async () => {
    renderPanel(detail(), "/feed");
    expect(await screen.findAllByRole("region", { name: "Fit" })).toHaveLength(1);
  });

  it("a capped item says scoring resumes tomorrow and has no button", async () => {
    renderPanel(detail({ fit: { view: "capped", fit: null, band: null, message: "Scoring resumes tomorrow.", canScore: false } }), "/feed");
    expect(await screen.findByText("Scoring resumes tomorrow.")).toBeTruthy();
    expect(screen.queryByRole("button", { name: "Score this job" })).toBeNull();
  });

  it("a role on the board links to its job page; one you had before links to that job", async () => {
    renderPanel(detail({ onBoard: { slug: "a-job" }, closedDuplicate: { slug: "old-job" } }));
    expect((await screen.findByRole("link", { name: "Open job page" })).getAttribute("href")).toBe("/jobs/a-job");
    expect(screen.getByText(/You had this job before/)).toBeTruthy();
    expect(screen.getByRole("link", { name: "Open it" }).getAttribute("href")).toBe("/jobs/old-job");
  });

  it("names itself by the role, says where it sits in the list, and shows pay, work mode and first seen", async () => {
    renderPanel(detail());
    expect(await screen.findByRole("dialog", { name: "Product Designer" })).toBeTruthy();
    expect(screen.getByText("Job 2 of 7")).toBeTruthy();
    expect(screen.getByText("85,000 to 100,000 EUR")).toBeTruthy();
    expect(screen.getByText("Hybrid")).toBeTruthy();
    expect(screen.getByText("First seen")).toBeTruthy();
  });

  it("Add to board calls its action", async () => {
    actions.addToBoardAction.mockResolvedValue({ ok: true, message: "Added to your board.", data: { slug: "a-job" } });
    renderPanel(detail());
    fireEvent.click(await screen.findByRole("button", { name: "Add to board" }));
    await waitFor(() => expect(actions.addToBoardAction).toHaveBeenCalledWith("11111111-1111-4111-8111-111111111111"));
  });

  it("Dismiss calls its action and closes the panel", async () => {
    actions.dismissAction.mockResolvedValue({ ok: true, message: "Dismissed." });
    renderPanel(detail(), "/feed?view=review");
    fireEvent.click(await screen.findByRole("button", { name: "Dismiss" }));
    await waitFor(() => expect(actions.dismissAction).toHaveBeenCalledWith("11111111-1111-4111-8111-111111111111"));
    await waitFor(() => expect(router.push).toHaveBeenCalledWith("/feed?view=review", { scroll: false }));
  });

  it("puts the actions under the title on a phone and beside the content on a wide screen", async () => {
    window.innerWidth = 390;
    renderPanel(detail());
    const add = await screen.findByRole("button", { name: "Add to board" });
    const posting = screen.getByRole("heading", { name: "About" });
    expect(add.compareDocumentPosition(posting) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    cleanup();
    window.innerWidth = 1280;
    renderPanel(detail());
    const wide = await screen.findByRole("button", { name: "Add to board" });
    expect(wide.compareDocumentPosition(screen.getByRole("heading", { name: "About" })) & Node.DOCUMENT_POSITION_PRECEDING).toBeTruthy();
  });

  it("shows the preset attribution", async () => {
    renderPanel(detail({ attribution: "Remotive" }), "/feed");
    expect(await screen.findByText(/via Remotive/)).toBeTruthy();
  });

  it("closing goes to the close link, which has no ?item", async () => {
    renderPanel(detail(), "/feed?group=source");
    fireEvent.click(await screen.findByRole("button", { name: "Close the job" }));
    await waitFor(() => expect(router.push).toHaveBeenCalledWith("/feed?group=source", { scroll: false }));
  });
  it("shows a posting as the sections it names, each its own region, in the posting's order", async () => {
    const bodyMd = "We build robots.\n\n## What you'll do\n\n- Lead design\n- Run research\n\n**About you:**\n\n- 6+ years\n\n## Benefits\n\n- Health cover";
    renderPanel(detail({ bodyMd }));
    const names = ["Posting", "What you'll do", "About you", "Benefits"];
    for (const name of names) expect(await screen.findByRole("region", { name })).toBeTruthy();
    const headings = names.map((name) => screen.getByRole("heading", { level: 3, name }));
    for (let i = 1; i < headings.length; i += 1) {
      expect(headings[i - 1]!.compareDocumentPosition(headings[i]!) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    }
    expect(screen.getByRole("region", { name: "What you'll do" }).querySelectorAll("li")).toHaveLength(2);
  });

  it("a one-line posting sits under one Posting heading", async () => {
    renderPanel(detail({ bodyMd: "Design the handheld tools. Fictional posting." }));
    expect(await screen.findByRole("region", { name: "Posting" })).toBeTruthy();
    expect(screen.getByText("Design the handheld tools. Fictional posting.")).toBeTruthy();
  });

  it("no posting text says so under Posting", async () => {
    renderPanel(detail({ bodyMd: null }));
    expect(await screen.findByRole("region", { name: "Posting" })).toBeTruthy();
  });

  it("the workplace shows the location and headquarters and links to the company profile", async () => {
    const company = { size: "200 to 500 people", industry: "Robotics", hq: "Boston and Rotterdam", summary: "Builds robots." };
    renderPanel(detail({ company, item: { ...detail().item, companyId: "22222222-2222-4222-8222-222222222222" } }));
    const workplace = await screen.findByRole("region", { name: "The workplace" });
    expect(workplace.textContent).toContain("Berlin");
    expect(workplace.textContent).toContain("Boston and Rotterdam");
    expect(screen.getByRole("link", { name: "Open the company profile" })).toBeTruthy();
  });

  it("a long company summary is clamped with Show more", async () => {
    const summary = "Acme builds picking robots. ".repeat(12).trim();
    renderPanel(detail({ company: { size: null, industry: null, hq: null, summary } }));
    const more = await screen.findByRole("button", { name: "Show more" });
    expect(more.getAttribute("aria-expanded")).toBe("false");
    fireEvent.click(more);
    expect(screen.getByRole("button", { name: "Show less" }).getAttribute("aria-expanded")).toBe("true");
  });
});

describe("ItemPanel view modes", () => {
  const frame = () => document.querySelector<HTMLElement>("[data-slot=detail-frame]");
  const scrim = () => document.querySelector("[data-slot=detail-frame-scrim]");

  it("opens as a side overlay by default: no backdrop, not modal, Side overlay checked", async () => {
    renderPanel(detail());
    await screen.findByRole("heading", { name: "Product Designer" });
    expect(frame()?.dataset.mode).toBe("overlay");
    expect(frame()?.getAttribute("aria-modal")).toBeNull();
    expect(scrim()).toBeNull();
    expect(screen.getByRole("radio", { name: "Side overlay" }).getAttribute("aria-checked")).toBe("true");
  });

  it("switches to a modal pop-up in place, keeps the same job and remembers the choice", async () => {
    renderPanel(detail());
    fireEvent.click(await screen.findByRole("radio", { name: "Pop-up" }));
    await waitFor(() => expect(frame()?.dataset.mode).toBe("popup"));
    expect(frame()?.getAttribute("aria-modal")).toBe("true");
    expect(scrim()).not.toBeNull();
    expect(screen.getByRole("heading", { name: "Product Designer" })).toBeTruthy();
    expect(window.localStorage.getItem(DETAIL_MODE_KEY)).toBe("popup");
    expect(router.replace).not.toHaveBeenCalled();
  });

  it("uses the remembered mode for the next job opened", async () => {
    window.localStorage.setItem(DETAIL_MODE_KEY, "popup");
    renderPanel(detail());
    await waitFor(() => expect(frame()?.dataset.mode).toBe("popup"));
    expect(screen.getByRole("radio", { name: "Pop-up" }).getAttribute("aria-checked")).toBe("true");
  });

  it("moves to the job's own page for full screen, keeping the list's filters", async () => {
    renderPanel(detail(), "/feed?view=all&q=design");
    fireEvent.click(await screen.findByRole("radio", { name: "Full screen" }));
    await waitFor(() =>
      expect(router.replace).toHaveBeenCalledWith("/feed/11111111-1111-4111-8111-111111111111?view=all&q=design", { scroll: false }),
    );
    expect(window.localStorage.getItem(DETAIL_MODE_KEY)).toBe("fullscreen");
  });

  it("goes straight to full screen when that is the remembered mode on a wide screen", async () => {
    window.localStorage.setItem(DETAIL_MODE_KEY, "fullscreen");
    renderPanel(detail());
    await waitFor(() => expect(router.replace).toHaveBeenCalledWith("/feed/11111111-1111-4111-8111-111111111111", { scroll: false }));
    expect(frame()).toBeNull();
  });

  it("keeps the phone sheet and hides the switcher on a phone, whatever is remembered", async () => {
    window.innerWidth = 390;
    window.localStorage.setItem(DETAIL_MODE_KEY, "fullscreen");
    renderPanel(detail());
    await waitFor(() => expect(frame()).not.toBeNull());
    expect(frame()?.getAttribute("aria-modal")).toBe("true");
    expect(screen.queryByRole("radiogroup", { name: "Detail view mode" })).toBeNull();
    expect(screen.getByRole("button", { name: "Close the job" })).toBeTruthy();
    expect(router.replace).not.toHaveBeenCalled();
  });

  it("on the full-screen page, shows Full screen checked and goes back to the panel URL for another mode", async () => {
    render(
      <LiveAnnouncerProvider>
        <ItemPanel detail={detail()} closeHref="/feed?view=all" position="Job 2 of 7" presentation="page" />
      </LiveAnnouncerProvider>,
    );
    expect((await screen.findByRole("radio", { name: "Full screen" })).getAttribute("aria-checked")).toBe("true");
    expect(document.querySelector("[data-slot=detail-page]")).not.toBeNull();
    fireEvent.click(screen.getByRole("radio", { name: "Side overlay" }));
    expect(router.replace).toHaveBeenCalledWith("/feed?view=all&item=11111111-1111-4111-8111-111111111111", { scroll: false });
    expect(window.localStorage.getItem(DETAIL_MODE_KEY)).toBe("overlay");
  });

  it.each(["popup", "overlay"])("closes with Escape and with the close button in %s", async (mode) => {
    window.localStorage.setItem(DETAIL_MODE_KEY, mode);
    renderPanel(detail(), "/feed?view=all");
    await waitFor(() => expect(frame()?.dataset.mode).toBe(mode));
    fireEvent.keyDown(screen.getByRole("heading", { name: "Product Designer" }), { key: "Escape" });
    await waitFor(() => expect(router.push).toHaveBeenCalledWith("/feed?view=all", { scroll: false }));
    router.push.mockClear();
    fireEvent.click(screen.getByRole("button", { name: "Close the job" }));
    expect(router.push).toHaveBeenCalledWith("/feed?view=all", { scroll: false });
  });

  it("closes the full-screen page back to the Feed list", async () => {
    render(
      <LiveAnnouncerProvider>
        <ItemPanel detail={detail()} closeHref="/feed?view=all" position={null} presentation="page" />
      </LiveAnnouncerProvider>,
    );
    fireEvent.click(await screen.findByRole("button", { name: "Close the job" }));
    expect(router.push).toHaveBeenCalledWith("/feed?view=all", { scroll: false });
  });
});

describe("detailHref", () => {
  it("swaps the path and the open item but keeps the list's filters", () => {
    expect(detailHref("/feed?view=all&item=abc", "/feed/abc")).toBe("/feed/abc?view=all");
    expect(detailHref("/feed", "/feed", "abc")).toBe("/feed?item=abc");
    expect(detailHref("/feed", "/feed/abc")).toBe("/feed/abc");
  });
});
