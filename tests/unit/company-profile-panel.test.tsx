// @vitest-environment jsdom
import * as React from "react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { act, fireEvent, render, screen, within } from "@testing-library/react";

const push = vi.fn();
const stopTrackingAction = vi.fn();
const saveCompanyNotesAction = vi.fn();
vi.mock("next/navigation", () => ({ useRouter: () => ({ push, refresh: vi.fn() }) }));
vi.mock("next/link", () => ({
  // `scroll` is Next's own prop; a plain anchor must not receive it.
  default: ({ href, children, ...rest }: { href: string; children: React.ReactNode; scroll?: boolean }) => {
    delete rest.scroll;
    return (
      <a href={href} {...rest}>
        {children}
      </a>
    );
  },
}));
vi.mock("@/app/(app)/companies/actions", () => ({
  stopTrackingAction: (id: string) => stopTrackingAction(id),
  saveCompanyNotesAction: (id: string, notes: string) => saveCompanyNotesAction(id, notes),
}));
// The two dialogs have their own tests; here only that the panel opens them matters.
vi.mock("@/components/job/edit-company-dialog", () => ({
  EditCompanyDialog: ({ open, company }: { open: boolean; company: { name: string } }) => (open ? <div role="dialog" aria-label={`Edit ${company.name}`} /> : null),
}));
vi.mock("@/components/feed/track-company-dialog", () => ({
  TrackCompanyDialog: ({ triggerLabel, companyName }: { triggerLabel: string; companyName: string }) => (
    <button type="button" data-company={companyName}>
      {triggerLabel}
    </button>
  ),
}));

import { CompanyProfilePanel } from "@/components/companies/company-profile-panel";
import type { CompanyOverview } from "@/lib/companies/overview";
import type { CompanyProfile } from "@/lib/companies/profile";

const day = (d: number) => new Date(Date.UTC(2026, 10, d, 12));

function overview(partial: Partial<CompanyOverview> = {}): CompanyOverview {
  return {
    id: "c1",
    name: "Acme Robotics",
    logoUrl: null,
    summary: "Builds warehouse picking robots and the fleet software that schedules them.",
    facts: [],
    company: { id: "c1", name: "Acme Robotics", size: "200 to 500 people", industry: "Robotics", hq: "Boston", careersUrl: "https://acme-robotics.example/careers" },
    jobs: [],
    research: [],
    tracking: {
      sourceId: "s1",
      reader: "Greenhouse board",
      lastCheck: day(30),
      openRoles: 2,
      matchingRoles: 1,
      health: "ok",
      healthLine: null,
      nextScanAt: null,
      canCheckNow: true,
      openCareersUrl: "https://acme-robotics.example/careers",
    },
    ...partial,
  };
}

function full(partial: Partial<CompanyProfile> = {}): CompanyProfile {
  return {
    overview: overview(),
    websiteUrl: "https://acme-robotics.example/",
    notesMd: "Met their design lead at a meetup.",
    review: null,
    openRoles: [
      { id: "f1", roleTitle: "Lead Product Designer, Fleet", location: "Remote", firstSeenAt: day(28), isNew: true, fit: { score: 84, band: "good" } },
      { id: "f2", roleTitle: "Design Systems Designer", location: null, firstSeenAt: day(30), isNew: false, fit: null },
    ],
    jobs: [
      { slug: "staff", roleTitle: "Staff Product Designer", stageLabel: "Applied", closed: false, addedAt: day(15), appliedAt: day(18) },
      { slug: "old", roleTitle: "Product Designer", stageLabel: "Closed · Rejected", closed: true, addedAt: day(1), appliedAt: null },
    ],
    people: [
      { id: "p1", name: "Dana Okafor", title: "Design Lead, Fleet", role: "hiring_manager", notesMd: "Prefers short case studies.", linkedinUrl: "https://example.com/dana" },
      { id: "p2", name: "Sam Reyes", title: null, role: null, notesMd: null, linkedinUrl: null },
    ],
    research: [{ key: "research", title: "Company research", updatedAt: day(26), jobSlug: "staff" }],
    ...partial,
  };
}

function sparse(): CompanyProfile {
  return {
    overview: overview({ id: "c2", name: "Brightwater Games", summary: null, company: { id: "c2", name: "Brightwater Games", industry: "Games" }, tracking: null }),
    websiteUrl: null,
    notesMd: null,
    review: null,
    openRoles: [],
    jobs: [],
    people: [],
    research: [],
  };
}

// A tab's name carries its count and attention mark ("Jobs, 4, needs attention"), so match anywhere.
function pick(label: RegExp) {
  fireEvent.click(within(screen.getByRole("tablist", { name: "Company sections" })).getByRole("tab", { name: label }));
}

beforeEach(() => {
  push.mockReset();
  stopTrackingAction.mockReset();
  saveCompanyNotesAction.mockReset();
  saveCompanyNotesAction.mockResolvedValue({ ok: true });
});

describe("CompanyProfilePanel", () => {
  it("is a modal named by the company, with its description, website and actions", () => {
    render(<CompanyProfilePanel profile={full()} closeHref="/companies" />);
    const dialog = screen.getByRole("dialog", { name: "Acme Robotics" });
    expect(dialog.getAttribute("aria-modal")).toBe("true");
    expect(within(dialog).getByText(/Builds warehouse picking robots/)).toBeTruthy();
    const site = within(dialog).getByRole("link", { name: "Website" });
    expect(site.getAttribute("href")).toBe("https://acme-robotics.example/");
    expect(site.getAttribute("rel")).toContain("noopener");
    expect(within(dialog).getByRole("button", { name: "Stop tracking" })).toBeTruthy();
    expect(within(dialog).getByRole("button", { name: "Edit company" })).toBeTruthy();
    expect(dialog.querySelector('[data-slot="company-logo"]')?.textContent).toBe("AR");
  });

  it("lists six sections with counts, and marks Jobs when a role is new", () => {
    render(<CompanyProfilePanel profile={full()} closeHref="/companies" />);
    const tabs = within(screen.getByRole("tablist", { name: "Company sections" })).getAllByRole("tab");
    expect(tabs.map((b) => b.textContent)).toEqual(["Overview", "Jobs4", "People2", "Notes", "Reviews", "Research1"]);
    expect(tabs[0].getAttribute("aria-selected")).toBe("true");
    expect(tabs[1].getAttribute("aria-label")).toBe("Jobs, 4, needs attention");
    expect(tabs[1].querySelector('[data-slot="detail-tabs-attention"]')).toBeTruthy();
    expect(tabs[2].getAttribute("aria-label")).toBe("People, 2");
    expect(tabs[2].querySelector('[data-slot="detail-tabs-attention"]')).toBeNull();
    // The tabs sit above the content, not beside it.
    expect(document.querySelector('[data-slot="float-panel-nav"]')).toBeNull();
  });

  it("has no attention mark once every open role has been seen", () => {
    const profile = full();
    render(<CompanyProfilePanel profile={{ ...profile, openRoles: profile.openRoles.map((role) => ({ ...role, isNew: false })) }} closeHref="/companies" />);
    expect(document.querySelector('[data-slot="detail-tabs-attention"]')).toBeNull();
    expect(screen.getByRole("tab", { name: "Jobs, 4" })).toBeTruthy();
  });

  it("Overview shows the known facts, where jobs are read from and tracking; the notes wait in their own tab", () => {
    render(<CompanyProfilePanel profile={full()} closeHref="/companies" />);
    const region = screen.getByRole("region", { name: "Overview" });
    const terms = Array.from(region.querySelectorAll("dt")).map((dt) => dt.textContent);
    expect(terms).toEqual(["Size", "Industry", "Location", "Careers page", "Jobs read from", "Tracking"]);
    expect(within(region).getByRole("link", { name: "acme-robotics.example/careers" }).getAttribute("href")).toBe("https://acme-robotics.example/careers");
    expect(within(region).getByText("Greenhouse board")).toBeTruthy();
    expect(within(region).getByText(/Tracked\./)).toBeTruthy();
    expect(screen.getByText("Met their design lead at a meetup.").closest("[hidden]")).toBeTruthy();
  });

  it("Jobs lists the Feed's open roles with their fit and the user's own jobs with their stage", () => {
    render(<CompanyProfilePanel profile={full()} closeHref="/companies" />);
    pick(/Jobs/);
    const region = screen.getByRole("region", { name: "Jobs" });
    const links = within(region).getAllByRole("link");
    expect(links.map((a) => a.getAttribute("href"))).toEqual(["/feed?item=f1", "/feed?item=f2", "/jobs/staff", "/jobs/old"]);
    expect(links[0].textContent).toContain("Lead Product Designer, Fleet");
    expect(links[0].textContent).toContain("New");
    expect(links[0].textContent).toContain("Remote");
    expect(links[0].textContent).toContain("84 Good fit");
    expect(links[1].textContent).toContain("Not scored");
    expect(links[2].textContent).toContain("Applied");
    expect(links[3].textContent).toContain("Closed · Rejected");
  });

  it("People shows each person with one role, their title and note, and a profile link when there is one", () => {
    render(<CompanyProfilePanel profile={full()} closeHref="/companies" />);
    pick(/^People/);
    const region = screen.getByRole("region", { name: "People" });
    const rows = within(region).getAllByRole("listitem");
    expect(rows).toHaveLength(2);
    expect(rows[0].textContent).toContain("Dana Okafor");
    expect(rows[0].textContent).toContain("Hiring manager");
    expect(rows[0].textContent).toContain("Design Lead, Fleet");
    expect(rows[0].textContent).toContain("Prefers short case studies.");
    expect(within(rows[0]).getByRole("link", { name: "Dana Okafor profile" }).getAttribute("href")).toBe("https://example.com/dana");
    expect(rows[0].querySelector('[data-slot="person-avatar"]')?.textContent).toBe("DO");
    expect(within(rows[1]).queryByRole("link")).toBeNull();
  });

  it("Research links each document to the job that opens it; Reviews says nothing is fetched", () => {
    render(<CompanyProfilePanel profile={full()} closeHref="/companies" />);
    pick(/^Research/);
    const link = within(screen.getByRole("region", { name: "Research" })).getByRole("link");
    expect(link.getAttribute("href")).toBe("/jobs/staff?tab=research&doc=company:research");
    expect(link.textContent).toContain("Company research");
    pick(/^Reviews/);
    const reviews = screen.getByRole("region", { name: "Reviews" });
    expect(within(reviews).getByText("No review summary yet.")).toBeTruthy();
    expect(within(reviews).getByText(/never fetches reviews/)).toBeTruthy();
  });

  it("Reviews shows a saved summary with its rating, source and date, and still says nothing is fetched", () => {
    render(
      <CompanyProfilePanel
        profile={full({
          review: {
            summaryMd: "**Good:** kind managers.\n\n**Watch for:** slow promotions.",
            rating: 4,
            source: "Two former designers",
            checkedAt: day(20),
          },
        })}
        closeHref="/companies"
      />,
    );
    pick(/^Reviews/);
    const reviews = screen.getByRole("region", { name: "Reviews" });
    expect(within(reviews).queryByText("No review summary yet.")).toBeNull();
    expect(within(reviews).getByText("4.0 out of 5")).toBeTruthy();
    expect(within(reviews).getByText("Two former designers")).toBeTruthy();
    expect(within(reviews).getByText(/slow promotions/)).toBeTruthy();
    expect(within(reviews).getByText(/never fetches reviews/)).toBeTruthy();
  });

  it("a review summary with no rating, source or date shows the text alone", () => {
    render(<CompanyProfilePanel profile={full({ review: { summaryMd: "Long hours near launches.", rating: null, source: null, checkedAt: null } })} closeHref="/companies" />);
    pick(/^Reviews/);
    const reviews = screen.getByRole("region", { name: "Reviews" });
    expect(within(reviews).queryByText(/out of 5/)).toBeNull();
    expect(within(reviews).queryByRole("term")).toBeNull();
    expect(within(reviews).getByText("Long hours near launches.")).toBeTruthy();
  });

  it("a sparse company gets a Track button, an Add one link and an empty state in every section", () => {
    render(<CompanyProfilePanel profile={sparse()} closeHref="/companies" />);
    const dialog = screen.getByRole("dialog", { name: "Brightwater Games" });
    expect(within(dialog).queryByRole("link", { name: "Website" })).toBeNull();
    expect(within(dialog).getByRole("button", { name: "Track" })).toBeTruthy();
    expect(within(dialog).queryByRole("button", { name: "Stop tracking" })).toBeNull();
    expect(within(dialog).getByText(/No description yet\./)).toBeTruthy();
    const overviewTerms = Array.from(screen.getByRole("region", { name: "Overview" }).querySelectorAll("dt")).map((dt) => dt.textContent);
    expect(overviewTerms).toEqual(["Industry", "Jobs read from", "Tracking"]);
    expect(screen.getByText("Not tracked")).toBeTruthy();
    pick(/Jobs/);
    expect(screen.getByText("No open roles found. Track this company to see new ones.")).toBeTruthy();
    expect(screen.getByText("None yet. Save a role from the Feed to start one.")).toBeTruthy();
    pick(/^People/);
    expect(screen.getByText("No people yet.")).toBeTruthy();
    pick(/^Notes/);
    expect(screen.getByRole("textbox", { name: "Your notes" })).toBeTruthy();
    pick(/^Research/);
    expect(screen.getByText("No research yet.")).toBeTruthy();
  });

  describe("Notes", () => {
    const NOTE = "Met their design lead at a meetup.";
    const type = (text: string) => fireEvent.change(screen.getByRole("textbox", { name: "Your notes" }), { target: { value: text } });
    const save = () =>
      act(async () => {
        fireEvent.click(screen.getByRole("button", { name: "Save notes" }));
      });

    it("shows the notes as written, with one button to edit them", () => {
      render(<CompanyProfilePanel profile={full()} closeHref="/companies" />);
      pick(/^Notes/);
      const region = screen.getByRole("region", { name: "Notes" });
      expect(within(region).getByRole("heading", { name: "Your notes" })).toBeTruthy();
      expect(within(region).getByText(NOTE).closest("[hidden]")).toBeNull();
      expect(within(region).getByRole("button", { name: "Edit notes" })).toBeTruthy();
      expect(within(region).queryByRole("textbox")).toBeNull();
    });

    it("Edit notes opens the text with the cursor in it; Save stays off until the text changes", () => {
      render(<CompanyProfilePanel profile={full()} closeHref="/companies" />);
      pick(/^Notes/);
      fireEvent.click(screen.getByRole("button", { name: "Edit notes" }));
      const field = screen.getByRole("textbox", { name: "Your notes" }) as HTMLTextAreaElement;
      expect(field.value).toBe(NOTE);
      expect(document.activeElement).toBe(field);
      expect(field.getAttribute("aria-describedby")).toBe(screen.getByText("Only you see these notes. Markdown works.").id);
      expect((screen.getByRole("button", { name: "Save notes" }) as HTMLButtonElement).disabled).toBe(true);
      type(`${NOTE} Follow up in January.`);
      expect((screen.getByRole("button", { name: "Save notes" }) as HTMLButtonElement).disabled).toBe(false);
    });

    it("saves the text for this company, shows it and says so", async () => {
      render(<CompanyProfilePanel profile={full()} closeHref="/companies" />);
      pick(/^Notes/);
      fireEvent.click(screen.getByRole("button", { name: "Edit notes" }));
      type("Asked about the fleet team.");
      await save();
      expect(saveCompanyNotesAction).toHaveBeenCalledWith("c1", "Asked about the fleet team.");
      const region = screen.getByRole("region", { name: "Notes" });
      expect(within(region).queryByRole("textbox")).toBeNull();
      expect(within(region).getByText("Asked about the fleet team.")).toBeTruthy();
      expect(within(region).queryByText(NOTE)).toBeNull();
      expect(within(region).getByRole("status").textContent).toBe("Notes saved.");
      expect(document.activeElement).toBe(within(region).getByRole("button", { name: "Edit notes" }));
    });

    it("Cmd or Ctrl with Enter saves", async () => {
      render(<CompanyProfilePanel profile={full()} closeHref="/companies" />);
      pick(/^Notes/);
      fireEvent.click(screen.getByRole("button", { name: "Edit notes" }));
      type("Shorter.");
      const form = screen.getByRole("textbox", { name: "Your notes" }).closest("form") as HTMLFormElement;
      form.requestSubmit = () => fireEvent.submit(form);
      await act(async () => {
        fireEvent.keyDown(screen.getByRole("textbox", { name: "Your notes" }), { key: "Enter", metaKey: true });
      });
      expect(saveCompanyNotesAction).toHaveBeenCalledWith("c1", "Shorter.");
    });

    it("Cancel puts the saved notes back and saves nothing", () => {
      render(<CompanyProfilePanel profile={full()} closeHref="/companies" />);
      pick(/^Notes/);
      fireEvent.click(screen.getByRole("button", { name: "Edit notes" }));
      type("Something else entirely.");
      fireEvent.click(screen.getByRole("button", { name: "Cancel" }));
      expect(saveCompanyNotesAction).not.toHaveBeenCalled();
      expect(screen.queryByRole("textbox")).toBeNull();
      expect(within(screen.getByRole("region", { name: "Notes" })).getByText(NOTE)).toBeTruthy();
    });

    it("a company with no notes opens straight on the box, with nothing to cancel", async () => {
      render(<CompanyProfilePanel profile={sparse()} closeHref="/companies" />);
      pick(/^Notes/);
      expect(screen.getByRole("textbox", { name: "Your notes" }).getAttribute("placeholder")).toBe("Who you met, what you learned, what to ask next time.");
      expect(screen.queryByRole("button", { name: "Cancel" })).toBeNull();
      expect((screen.getByRole("button", { name: "Save notes" }) as HTMLButtonElement).disabled).toBe(true);
      type("   ");
      expect((screen.getByRole("button", { name: "Save notes" }) as HTMLButtonElement).disabled).toBe(true);
      type("First call went well.");
      await save();
      expect(saveCompanyNotesAction).toHaveBeenCalledWith("c2", "First call went well.");
      expect(screen.getByRole("button", { name: "Edit notes" })).toBeTruthy();
    });

    it("saving an empty box clears the notes and says so", async () => {
      render(<CompanyProfilePanel profile={full()} closeHref="/companies" />);
      pick(/^Notes/);
      fireEvent.click(screen.getByRole("button", { name: "Edit notes" }));
      type("");
      await save();
      expect(saveCompanyNotesAction).toHaveBeenCalledWith("c1", "");
      const region = screen.getByRole("region", { name: "Notes" });
      expect(within(region).getByRole("status").textContent).toBe("Notes cleared.");
      expect((within(region).getByRole("textbox", { name: "Your notes" }) as HTMLTextAreaElement).value).toBe("");
      expect(within(region).queryByText(NOTE)).toBeNull();
    });

    it("a failed save says why and keeps the text", async () => {
      saveCompanyNotesAction.mockResolvedValue({ ok: false, message: "Use 50,000 characters or fewer." });
      render(<CompanyProfilePanel profile={full()} closeHref="/companies" />);
      pick(/^Notes/);
      fireEvent.click(screen.getByRole("button", { name: "Edit notes" }));
      type("Too long, say.");
      await save();
      const region = screen.getByRole("region", { name: "Notes" });
      expect(within(region).getByRole("alert").textContent).toBe("Use 50,000 characters or fewer.");
      const field = within(region).getByRole("textbox", { name: "Your notes" }) as HTMLTextAreaElement;
      expect(field.value).toBe("Too long, say.");
      expect(field.getAttribute("aria-invalid")).toBe("true");
    });

    it("unsaved text survives a look at another tab, and Escape in the box does not close the panel on it", async () => {
      render(<CompanyProfilePanel profile={full()} closeHref="/companies" />);
      pick(/^Notes/);
      fireEvent.click(screen.getByRole("button", { name: "Edit notes" }));
      type("Half a thought");
      pick(/^People/);
      pick(/^Notes/);
      const field = screen.getByRole("textbox", { name: "Your notes" }) as HTMLTextAreaElement;
      expect(field.value).toBe("Half a thought");
      await act(async () => {
        fireEvent.keyDown(field, { key: "Escape" });
      });
      expect(push).not.toHaveBeenCalled();
    });

    it("shows the page's newer notes once they arrive", async () => {
      const { rerender } = render(<CompanyProfilePanel profile={full()} closeHref="/companies" />);
      pick(/^Notes/);
      fireEvent.click(screen.getByRole("button", { name: "Edit notes" }));
      type("Saved here.");
      await save();
      rerender(<CompanyProfilePanel profile={full({ notesMd: "Saved here, then edited in the form." })} closeHref="/companies" />);
      expect(within(screen.getByRole("region", { name: "Notes" })).getByText("Saved here, then edited in the form.")).toBeTruthy();
    });
  });

  it("Add one and Edit company open the edit dialog", () => {
    render(<CompanyProfilePanel profile={sparse()} closeHref="/companies" />);
    expect(screen.queryByRole("dialog", { name: "Edit Brightwater Games" })).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: "Add one" }));
    expect(screen.getByRole("dialog", { name: "Edit Brightwater Games" })).toBeTruthy();
  });

  it("Stop tracking runs the action and says the result inside the panel", async () => {
    stopTrackingAction.mockResolvedValue({ ok: true, data: { message: "" } });
    render(<CompanyProfilePanel profile={full()} closeHref="/companies" />);
    await act(async () => {
      fireEvent.click(screen.getByRole("button", { name: "Stop tracking" }));
    });
    expect(stopTrackingAction).toHaveBeenCalledWith("c1");
    const dialog = screen.getByRole("dialog", { name: "Acme Robotics" });
    expect(within(dialog).getByRole("status").textContent).toBe("Stopped tracking Acme Robotics.");
  });

  it("back and Escape go to the close address without scrolling the list", async () => {
    render(<CompanyProfilePanel profile={full()} closeHref="/companies" />);
    fireEvent.click(screen.getByRole("button", { name: "Back to Companies" }));
    expect(push).toHaveBeenCalledWith("/companies", { scroll: false });
    push.mockReset();
    await act(async () => {
      fireEvent.keyDown(screen.getByRole("dialog", { name: "Acme Robotics" }), { key: "Escape" });
    });
    expect(push).toHaveBeenCalledWith("/companies", { scroll: false });
  });
});
