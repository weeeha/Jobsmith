// @vitest-environment jsdom
import * as React from "react";
import { describe, expect, it, vi } from "vitest";
import { fireEvent, render, screen, within } from "@testing-library/react";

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
// The tracking line and the two dialogs have their own tests; the card only places them.
vi.mock("@/components/feed/tracking-line", () => ({
  TrackingLine: ({ companyName }: { companyName: string }) => <div data-testid="tracking-line">{companyName} tracking</div>,
}));
vi.mock("@/components/feed/track-company-dialog", () => ({
  TrackCompanyDialog: ({ triggerLabel }: { triggerLabel: string }) => <button type="button">{triggerLabel}</button>,
}));
vi.mock("@/components/job/edit-company-dialog", () => ({
  EditCompanyDialog: ({ open, company }: { open: boolean; company: { name: string } }) => (open ? <div role="dialog" aria-label={`Edit ${company.name}`} /> : null),
}));

import { CompanyCard } from "@/components/companies/company-card";
import type { CompanyOverview } from "@/lib/companies/overview";

function overview(partial: Partial<CompanyOverview> = {}): CompanyOverview {
  return {
    id: "c1",
    name: "Acme Robotics",
    logoUrl: null,
    summary: "Builds warehouse picking robots.",
    facts: ["Robotics", "Boston", "200 to 500 people"],
    company: { id: "c1", name: "Acme Robotics", industry: "Robotics", hq: "Boston", size: "200 to 500 people" },
    jobs: [
      { slug: "staff", roleTitle: "Staff Product Designer", stageLabel: "Applied", closed: false },
      { slug: "old", roleTitle: "Product Designer", stageLabel: "Closed", closed: true },
    ],
    research: [{ key: "research", title: "Company research", jobSlug: "staff" }],
    tracking: null,
    ...partial,
  };
}

describe("CompanyCard", () => {
  it("is an article named by the company, whose name opens the profile panel", () => {
    render(<CompanyCard company={overview()} />);
    const card = screen.getByRole("article", { name: "Acme Robotics" });
    const name = within(card).getByRole("link", { name: "Acme Robotics" });
    expect(name.getAttribute("href")).toBe("/companies?company=c1");
    // A company name used as a heading carries no underline (design rule 7).
    expect(name.className).not.toMatch(/\bunderline\b/);
    expect(within(card).getByRole("heading", { level: 2, name: "Acme Robotics" })).toBeTruthy();
  });

  it("shows the monogram without a logo and the image with one", () => {
    const { container, rerender } = render(<CompanyCard company={overview()} />);
    expect(container.querySelector('[data-slot="company-logo"]')?.textContent).toBe("AR");
    rerender(<CompanyCard company={overview({ logoUrl: "/api/assets/a1" })} />);
    expect(container.querySelector('[data-slot="company-logo"] img')).not.toBeNull();
  });

  it("shows one icon line per known fact, in order, and the description", () => {
    render(<CompanyCard company={overview()} />);
    const facts = screen.getByRole("list", { name: "About Acme Robotics" });
    const lines = within(facts).getAllByRole("listitem");
    expect(lines.map((line) => line.textContent)).toEqual(["Robotics", "Boston", "200 to 500 people"]);
    // Each line carries its own decorative icon.
    for (const line of lines) {
      expect(line.querySelector("svg")?.getAttribute("aria-hidden")).toBe("true");
    }
    expect(screen.getByText("Builds warehouse picking robots.")).toBeTruthy();
  });

  it("skips blank facts and says so when none are known", () => {
    const { rerender } = render(
      <CompanyCard company={overview({ company: { id: "c1", name: "Acme Robotics", industry: "  ", hq: "Boston", size: null } })} />,
    );
    expect(within(screen.getByRole("list", { name: "About Acme Robotics" })).getAllByRole("listitem").map((li) => li.textContent)).toEqual([
      "Boston",
    ]);
    rerender(<CompanyCard company={overview({ company: { id: "c1", name: "Acme Robotics" } })} />);
    expect(within(screen.getByRole("list", { name: "About Acme Robotics" })).getByRole("listitem").textContent).toBe("No details yet");
  });

  it("has a cover band in a tone that stays the same for the same company", () => {
    const { container, rerender } = render(<CompanyCard company={overview()} />);
    const tone = screen.getByRole("article").getAttribute("data-tone");
    expect(tone).toMatch(/^(blue|green|amber|orange|ink)$/);
    expect(container.querySelector(".tone-band")?.getAttribute("aria-hidden")).toBe("true");
    rerender(<CompanyCard company={overview({ name: "Renamed" })} />);
    expect(screen.getByRole("article").getAttribute("data-tone")).toBe(tone);
    // The logo stands on the band at the card's large size.
    expect(container.querySelector('[data-slot="company-logo"]')?.getAttribute("data-size")).toBe("xl");
  });

  it("offers to add a description when there is none, which opens Edit company", () => {
    render(<CompanyCard company={overview({ summary: null })} />);
    expect(screen.getByText(/No description yet\./)).toBeTruthy();
    expect(screen.queryByRole("dialog")).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: "Add one" }));
    expect(screen.getByRole("dialog", { name: "Edit Acme Robotics" })).toBeTruthy();
  });

  it("lists the user's jobs with their stage, counts active and closed, and links shared research", () => {
    render(<CompanyCard company={overview()} />);
    expect(screen.getByRole("heading", { level: 3 }).textContent).toBe("Your jobs 1 active, 1 closed");
    expect(screen.getByRole("link", { name: "Staff Product Designer" }).getAttribute("href")).toBe("/jobs/staff");
    expect(screen.getByRole("link", { name: "Product Designer" }).getAttribute("href")).toBe("/jobs/old");
    expect(screen.getByRole("link", { name: "Company research" }).getAttribute("href")).toBe("/jobs/staff?tab=research&doc=company:research");
  });

  it("says so when the company has no jobs on the board", () => {
    render(<CompanyCard company={overview({ jobs: [], research: [] })} />);
    expect(screen.getByRole("heading", { level: 3 }).textContent).toBe("Your jobs 0");
    expect(screen.getByText("None on your board yet.")).toBeTruthy();
  });

  it("shows the tracking line for a tracked company and a Track button for one that is not", () => {
    const tracking = { sourceId: "s1", reader: "Greenhouse board", lastCheck: null, openRoles: 0, matchingRoles: 0, health: "ok" as const, healthLine: null, nextScanAt: null, canCheckNow: true, openCareersUrl: null };
    const { rerender } = render(<CompanyCard company={overview({ tracking })} />);
    expect(screen.getByTestId("tracking-line").textContent).toBe("Acme Robotics tracking");
    expect(screen.queryByRole("button", { name: "Track" })).toBeNull();
    rerender(<CompanyCard company={overview()} />);
    expect(screen.queryByTestId("tracking-line")).toBeNull();
    expect(screen.getByText("Not tracked")).toBeTruthy();
    expect(screen.getByRole("button", { name: "Track" })).toBeTruthy();
  });
});
