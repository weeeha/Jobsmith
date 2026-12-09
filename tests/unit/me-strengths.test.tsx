// @vitest-environment jsdom
import { describe, expect, it, vi } from "vitest";
import { render, screen, within } from "@testing-library/react";

import { StrengthsSummaryCard, StrengthsTab } from "@/components/me/strengths";
import { EMPTY_ME, type MeDoc } from "@/lib/me/doc";
import type { MePageData } from "@/lib/me/load";

vi.mock("@/app/(app)/me/actions", () => ({ saveMeSectionAction: vi.fn(), proposeMeAction: vi.fn() }));
vi.mock("sonner", () => ({ toast: { success: vi.fn(), error: vi.fn() } }));

const none: MePageData["strengths"] = { prep: [], marked: 0, questions: 0, postings: { rows: [], none: [], jobs: 0 }, fit: [] };
const skilled: MeDoc = { ...EMPTY_ME, skills: [{ id: "g1", name: "Craft", skills: ["Figma", "Mentoring"] }] };

describe("strengths and gaps", () => {
  it("says what is missing and links to the page that fills it", () => {
    render(<StrengthsTab me={EMPTY_ME} data={none} />);
    expect(screen.getByRole("link", { name: "Open Library" }).getAttribute("href")).toBe("/library");
    expect(screen.getByRole("link", { name: "Add skills" }).getAttribute("href")).toBe("/me?tab=skills");
    expect(screen.getByRole("link", { name: "Open Board" }).getAttribute("href")).toBe("/board");
  });

  it("shows the role alone for a scored job whose company is missing", () => {
    const data: MePageData["strengths"] = {
      ...none,
      fit: [{ slug: "design-lead", roleTitle: "Design Lead", companyName: "", score: 64, cons: ["No examples of managing designers."], scoredAt: new Date("2026-11-28T10:00:00Z") }],
    };
    render(<StrengthsTab me={skilled} data={data} />);
    const link = screen.getByRole("link", { name: "Design Lead" });
    expect(link.getAttribute("href")).toBe("/jobs/design-lead");
    expect(screen.getByText("Fit 64, scored Nov 28")).toBeTruthy();
  });

  it("draws the prep table with a drill link only where there is one", () => {
    const data: MePageData["strengths"] = {
      ...none,
      marked: 3,
      questions: 4,
      prep: [
        { key: "leadership", section: "Leadership", total: 4, solid: 1, okay: 0, shaky: 2, unmarked: 1, drillHref: "/jobs/design-lead/drill?doc=bank" },
        { key: "process", section: "Process", total: 2, solid: 2, okay: 0, shaky: 0, unmarked: 0, drillHref: null },
      ],
    };
    render(<StrengthsTab me={skilled} data={data} />);
    expect(screen.getByText("3 of 4 questions marked")).toBeTruthy();
    expect(screen.getByText("2 of 4 shaky")).toBeTruthy();
    expect(screen.getAllByRole("link", { name: /Drill this section/ })).toHaveLength(1);
  });

  it("lists skills no posting names, and counts the ones that are named", () => {
    const data: MePageData["strengths"] = { ...none, postings: { rows: [{ skill: "Figma", count: 3 }], none: ["Mentoring"], jobs: 4 } };
    render(<StrengthsTab me={skilled} data={data} />);
    expect(screen.getByText("3 of 4")).toBeTruthy();
    expect(screen.getByText("Mentoring.", { exact: false })).toBeTruthy();
  });

  it("with skills but no saved postings, says what would fill the block", () => {
    render(<StrengthsTab me={skilled} data={none} />);
    const block = screen.getByRole("region", { name: "How often saved postings ask for your skills" });
    expect(within(block).getByText("No saved postings yet. Save a job with its posting text, and each skill shows how many postings name it.")).toBeTruthy();
    expect(within(block).getByRole("link", { name: "Open Board" }).getAttribute("href")).toBe("/board");
    expect(within(block).queryByText("In no saved posting:")).toBeNull();
  });

  it("keeps a section named Other questions apart from the questions with no section", () => {
    const error = vi.spyOn(console, "error").mockImplementation(() => {});
    const data: MePageData["strengths"] = {
      ...none,
      marked: 2,
      questions: 3,
      prep: [
        { key: "other questions", section: "Other questions", total: 2, solid: 1, okay: 0, shaky: 1, unmarked: 0, drillHref: "/jobs/a/drill?section=Other%20questions" },
        { key: "", section: "Other questions", total: 1, solid: 0, okay: 0, shaky: 0, unmarked: 1, drillHref: null },
      ],
    };
    render(<StrengthsTab me={skilled} data={data} />);
    expect(screen.getAllByRole("rowheader", { name: "Other questions" })).toHaveLength(2);
    expect(error.mock.calls.some((c) => String(c[0]).includes("same key"))).toBe(false);
    error.mockRestore();
  });

  it("the Profile summary says nothing to show yet when all three blocks are empty", () => {
    render(<StrengthsSummaryCard data={none} />);
    expect(screen.getByText("Fills in from your prep marks, your saved jobs and their fit scores. Nothing to show yet.")).toBeTruthy();
    expect(screen.getByRole("link", { name: "Strengths and gaps" }).getAttribute("href")).toBe("/me?tab=gaps");
  });
});
