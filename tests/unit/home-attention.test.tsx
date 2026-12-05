// @vitest-environment jsdom
import { describe, expect, it, vi, beforeEach } from "vitest";
import { act, cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import { LiveAnnouncerProvider } from "@/components/live-announcer";
import { markAppliedFromHomeAction, markDoneFromHomeAction, snoozeFromHomeAction } from "@/app/(app)/home-actions";
import { markResearchedAction } from "@/app/(app)/jobs/[slug]/actions";
import { AttentionList } from "@/components/home/attention-list";
import type { AttentionItem } from "@/lib/attention/items";

vi.mock("@/app/(app)/home-actions", () => ({
  markDoneFromHomeAction: vi.fn(),
  markAppliedFromHomeAction: vi.fn(),
  snoozeFromHomeAction: vi.fn(),
}));
vi.mock("@/app/(app)/jobs/[slug]/actions", () => ({ markResearchedAction: vi.fn() }));
vi.mock("sonner", () => ({ toast: { error: vi.fn(), success: vi.fn() } }));

const at = new Date("2026-10-16T10:30:00Z");
const j = (n: number, role: string) => ({ id: `job-${n}`, slug: `job-${n}`, roleTitle: role, companyId: "c1", companyName: "Acme", nextAction: null });
const items: AttentionItem[] = [
  { kind: "interview", job: j(1, "Role 1"), stage: { id: "s1", label: "Recruiter screen", scheduledAt: at, format: "video" }, researched: true, prep: { questions: 30, solid: 12 }, researchAgeDays: null },
  { kind: "due", job: j(2, "Role 2"), nextAction: "Send link", at, overdue: true },
  { kind: "follow_up", job: j(3, "Role 3"), quietDays: 9, appliedAt: at },
  { kind: "saved", job: j(4, "Role 4"), days: 4, savedAt: at },
  { kind: "passed", job: j(5, "Role 5"), stage: { id: "s5", label: "Hiring manager", scheduledAt: at, format: null } },
];

function renderList(list = items) {
  return render(
    <LiveAnnouncerProvider>
      <AttentionList items={list} />
    </LiveAnnouncerProvider>,
  );
}

describe("AttentionList prep line", () => {
  it("shows the confidence line under the meta line of an interview", () => {
    renderList();
    expect(screen.getByText("12 of 30 solid")).toBeTruthy();
  });

  it("links 'No prep yet' to the hub", () => {
    const empty: AttentionItem[] = [{ ...(items[0] as Extract<AttentionItem, { kind: "interview" }>), prep: { questions: 0, solid: 0 }, researchAgeDays: null }];
    renderList(empty);
    const link = screen.getByRole("link", { name: "No prep yet" });
    expect(link.getAttribute("href")).toBe("/jobs/job-1?tab=prep");
  });
});

describe("AttentionList", () => {
  beforeEach(() => {
    cleanup();
    vi.mocked(markDoneFromHomeAction).mockReset();
    vi.mocked(markAppliedFromHomeAction).mockReset();
    vi.mocked(snoozeFromHomeAction).mockReset();
  });

  it("renders the groups in order with counts", () => {
    renderList();
    const headings = screen.getAllByRole("heading", { level: 2 }).map((h) => h.textContent);
    expect(headings).toEqual([
      "Interviews in the next 72 hours 1",
      "Due today or overdue 1",
      "Follow up? 1",
      "Apply or drop 1",
      "Mark it done and add notes 1",
    ]);
  });

  it("shows the right primary action per kind and no Snooze on the interview", () => {
    renderList();
    const prep = screen.getByRole("link", { name: "Open prep" });
    expect(prep.getAttribute("href")).toBe("/jobs/job-1?tab=prep");
    expect(screen.getByRole("button", { name: "Mark done" })).toBeTruthy();
    expect(screen.getByRole("link", { name: "Set next action" }).getAttribute("href")).toBe("/jobs/job-3");
    expect(screen.getByRole("button", { name: "Mark applied" })).toBeTruthy();
    expect(screen.getByRole("link", { name: "Add notes" }).getAttribute("href")).toBe("/jobs/job-5");

    const interviewGroup = screen.getByRole("group", { name: "Actions for Role 1 at Acme" });
    expect(within(interviewGroup).queryByRole("button", { name: /Snooze/ })).toBeNull();
    expect(screen.getAllByRole("button", { name: /Snooze/ })).toHaveLength(4);
  });

  it("Mark done calls the action with the job id", async () => {
    vi.mocked(markDoneFromHomeAction).mockResolvedValue({ ok: true, data: null });
    renderList();
    await act(async () => {
      fireEvent.click(screen.getByRole("button", { name: "Mark done" }));
      await Promise.resolve();
    });
    expect(markDoneFromHomeAction).toHaveBeenCalledWith("job-2");
  });

  it("shows the empty state with a board link", () => {
    renderList([]);
    expect(screen.getByText("Nothing needs you today.")).toBeTruthy();
    expect(screen.getByRole("link", { name: "Open the board" }).getAttribute("href")).toBe("/board");
  });

  it("offers Mark as researched on an interview with no research, and calls the action with the job id", async () => {
    vi.mocked(markResearchedAction).mockResolvedValue({ ok: true, data: null });
    const unresearched = [{ ...(items[0] as Extract<AttentionItem, { kind: "interview" }>), researched: false }];
    renderList(unresearched);
    await act(async () => {
      fireEvent.click(screen.getByRole("button", { name: "Mark as researched" }));
      await Promise.resolve();
    });
    expect(markResearchedAction).toHaveBeenCalledWith("job-1");
  });

  it("does not offer it once the interview is researched", () => {
    renderList();
    expect(screen.queryByRole("button", { name: "Mark as researched" })).toBeNull();
  });
});

describe("AttentionList research age note", () => {
  const interview = items[0] as Extract<AttentionItem, { kind: "interview" }>;

  it("renders the note under the meta line and before the prep line, in that order", () => {
    const { container } = renderList([{ ...interview, researchAgeDays: 41 }]);
    const lines = [...container.querySelectorAll("li p")].map((p) => p.textContent);
    const note = lines.indexOf("Research is 41 days old");
    expect(note).toBeGreaterThan(2);
    expect(lines.indexOf("12 of 30 solid")).toBe(note + 1);
    expect(lines[note - 1]).toContain("Video");
  });

  it("shows no note when the research is not stale", () => {
    renderList([{ ...interview, researchAgeDays: 12 }]);
    expect(screen.queryByText(/Research is/)).toBeNull();
  });
});
