// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup, render, screen } from "@testing-library/react";
import { DebriefsBlock } from "@/components/debrief/debriefs-block";
import { DebriefStageLink } from "@/components/job/stage-detail-sheet";
import type { DebriefBlockRow } from "@/lib/debrief/list";

vi.mock("@/app/(app)/jobs/[slug]/actions", () => ({ saveStageDetailAction: vi.fn() }));
vi.mock("@/app/(app)/board/actions", () => ({ moveAction: vi.fn() }));

afterEach(cleanup);

const base: DebriefBlockRow = {
  stageId: "st1",
  stageLabel: "Recruiter screen",
  stageKind: "recruiter_screen",
  scheduledAt: new Date("2026-12-01T15:00:00Z"),
  latestDebriefId: null,
  state: "none",
  toReview: 0,
  appliedAt: null,
};

describe("DebriefsBlock", () => {
  it("renders nothing without interviews", () => {
    const { container } = render(<DebriefsBlock slug="design-lead" rows={[]} />);
    expect(container.innerHTML).toBe("");
  });

  it("gives each interview one next step: write, review or open", () => {
    render(
      <DebriefsBlock
        slug="design-lead"
        rows={[
          base,
          { ...base, stageId: "st2", stageLabel: "Hiring manager", latestDebriefId: "d2", state: "pending", toReview: 3 },
          { ...base, stageId: "st3", stageLabel: "Panel", latestDebriefId: "d3", state: "reviewed" },
        ]}
      />,
    );
    expect(screen.getByRole("heading", { name: "Debriefs" })).toBeTruthy();
    expect(screen.getByText("No debrief yet")).toBeTruthy();
    expect(screen.getByText("3 to review")).toBeTruthy();
    expect(screen.getByText("Reviewed")).toBeTruthy();
    expect(screen.getByRole("link", { name: "Debrief: Recruiter screen" }).getAttribute("href")).toBe(
      "/jobs/design-lead/debrief/new?stage=st1",
    );
    expect(screen.getByRole("link", { name: "Review: Hiring manager" }).getAttribute("href")).toBe("/jobs/design-lead/debrief/d2");
    expect(screen.getByRole("link", { name: "Open: Panel" }).getAttribute("href")).toBe("/jobs/design-lead/debrief/d3");
  });
});

describe("DebriefStageLink", () => {
  const stage = { id: "st1", label: "Recruiter screen", kind: "recruiter_screen" as const, scheduledAt: new Date(Date.now() - 86_400_000), format: null, outcomeMd: null };

  it("links an interview that has happened to its debrief", () => {
    render(<DebriefStageLink slug="design-lead" stage={stage as never} />);
    expect(screen.getByRole("link", { name: "Debrief this interview" }).getAttribute("href")).toBe(
      "/jobs/design-lead/debrief/new?stage=st1",
    );
  });

  it("hides for future interviews and for stages that are not interviews", () => {
    render(<DebriefStageLink slug="design-lead" stage={{ ...stage, scheduledAt: new Date(Date.now() + 86_400_000) } as never} />);
    render(<DebriefStageLink slug="design-lead" stage={{ ...stage, kind: "applied" } as never} />);
    render(<DebriefStageLink slug={undefined} stage={stage as never} />);
    expect(screen.queryByRole("link")).toBeNull();
  });

  it("shows for an interview with no date", () => {
    render(<DebriefStageLink slug="design-lead" stage={{ ...stage, scheduledAt: null } as never} />);
    expect(screen.getByRole("link", { name: "Debrief this interview" })).toBeTruthy();
  });
});
