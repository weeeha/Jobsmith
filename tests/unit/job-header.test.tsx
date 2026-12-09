// @vitest-environment jsdom
import * as React from "react";
import { describe, expect, it, vi } from "vitest";
import { render, screen, within } from "@testing-library/react";

vi.mock("next/link", () => ({
  default: ({ href, children, ...rest }: { href: string; children: React.ReactNode }) => (
    <a href={href} {...rest}>
      {children}
    </a>
  ),
}));
vi.mock("@/app/(app)/board/actions", () => ({ closeAction: vi.fn(), reopenAction: vi.fn() }));
vi.mock("@/components/live-announcer", () => ({ useAnnounce: () => vi.fn() }));
// The dialogs and the review notice have their own tests; the header only places them.
vi.mock("@/components/job/edit-details-dialog", () => ({ EditDetailsDialog: () => null }));
vi.mock("@/components/board/close-dialog", () => ({ CloseDialog: () => null }));
vi.mock("@/components/job/review-notice", () => ({ ReviewNotice: () => null }));

import { JobHeader } from "@/components/job/job-header";

const opportunity = {
  id: "o1",
  roleTitle: "Design Lead",
  sourceUrl: "https://example.com/jobs/1",
  location: "Berlin, Germany",
  status: "active" as const,
  closedReason: null,
  closedAt: null,
  workMode: "remote" as const,
  compMin: 100000,
  compMax: null,
  compCurrency: "EUR",
  compNote: null,
  myAsk: null,
};

describe("JobHeader", () => {
  it("leads with the title, links the company's profile and lists the job's facts with the stage", () => {
    const { container } = render(
      <JobHeader opportunity={opportunity} companyName="Northwind Labs" companyId="c9" stageLabel="Applied" needsReview={false} />,
    );
    const title = screen.getByRole("heading", { level: 1, name: "Design Lead" });
    expect(title.className).toMatch(/\btext-2xl\b/);
    expect(title.className).toMatch(/\bspacious:text-3xl\b/);
    expect(screen.getByRole("link", { name: "Northwind Labs" }).getAttribute("href")).toBe("/companies?company=c9");
    const facts = within(screen.getByRole("list", { name: "Job facts" })).getAllByRole("listitem").map((li) => li.textContent);
    expect(facts).toEqual(["Berlin, Germany", "Remote", `${(100000).toLocaleString()} EUR`, "Applied"]);
    expect(screen.getByRole("link", { name: "Original posting" }).getAttribute("href")).toBe("https://example.com/jobs/1");
    // The company logo (monogram here) sits beside the title on a wide screen.
    expect(container.querySelector('[data-slot="company-logo"]')?.textContent).toBe("NL");
    expect(screen.getByRole("button", { name: "Job actions" })).toBeTruthy();
  });

  it("drops the chips it has no facts for", () => {
    render(
      <JobHeader
        opportunity={{ ...opportunity, location: null, workMode: null, compMin: null, sourceUrl: null }}
        companyName="Northwind Labs"
        companyId="c9"
        needsReview={false}
      />,
    );
    expect(screen.queryByRole("list", { name: "Job facts" })).toBeNull();
    expect(screen.queryByRole("link", { name: "Original posting" })).toBeNull();
  });
});
