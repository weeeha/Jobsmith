// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { act, cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import { Toaster } from "sonner";
import { LiveAnnouncerProvider } from "@/components/live-announcer";
import { SuggestionRow } from "@/components/debrief/suggestion-row";
import { ReviewScreen, type ReviewGroup } from "@/components/debrief/review-screen";
import { applyDebriefAction, decideSuggestionAction } from "@/app/(app)/jobs/[slug]/debrief/actions";
import type { SuggestionView } from "@/lib/debrief/review";
import { rowModel } from "@/lib/debrief/view";

vi.mock("next/navigation", () => ({ useRouter: () => ({ refresh: vi.fn(), push: vi.fn() }) }));
vi.mock("@/app/(app)/jobs/[slug]/debrief/actions", () => ({
  acceptGroupAction: vi.fn(),
  applyDebriefAction: vi.fn(),
  decideSuggestionAction: vi.fn(),
  deleteDebriefAction: vi.fn(),
  editSuggestionAction: vi.fn(),
  markReviewedAction: vi.fn(),
  setDebriefStageAction: vi.fn(),
}));

const DEBRIEF = "33333333-3333-4333-8333-333333333333";
const ctx = {
  bankTitles: { "bank-screen": "Recruiter screen questions" },
  stageLabels: {},
  nextBank: { key: "bank-screen", title: "Recruiter screen questions" },
  formatDate: (d: string) => d,
  stageLabel: "Recruiter screen",
};

function asked(id: string, over: Partial<SuggestionView> = {}, payload: Record<string, unknown> = {}): SuggestionView {
  return {
    id,
    kind: "asked",
    analyzer: "form",
    status: "pending",
    edited: null,
    quote: null,
    warnings: [],
    applyError: null,
    applied: false,
    position: 0,
    live: { mark: "shaky", nextAction: null },
    payload: {
      v: 1,
      askedText: `Asked ${id}`,
      outcome: "held",
      reason: null,
      match: { questionKey: "q1", artifactKey: "bank-screen", number: 3, questionText: "Q", similarity: 1 },
      candidates: [],
      markTo: "okay",
      newQuestion: null,
      ...payload,
    },
    ...over,
  } as SuggestionView;
}

function renderRow(view: SuggestionView, handlers = { onDecide: vi.fn(), onEdit: vi.fn() }) {
  render(
    <ul>
      <SuggestionRow model={rowModel(view, ctx)} status={view.status} applied={view.applied} busy={false} {...handlers} />
    </ul>,
  );
  return handlers;
}

afterEach(() => {
  cleanup();
  vi.clearAllMocks();
});

describe("SuggestionRow", () => {
  it("shows the ask, its bank match and the mark it sets", () => {
    renderRow(asked("a"));
    expect(screen.getByText("Asked a")).toBeTruthy();
    expect(screen.getByText("Question 3 in Recruiter screen questions")).toBeTruthy();
    expect(screen.getByText("Shaky")).toBeTruthy();
    expect(screen.getByText("Okay")).toBeTruthy();
  });

  it("says 'Not in your bank' for an unmatched ask and warns on a low match", () => {
    renderRow(asked("b", {}, { match: null, markTo: null, newQuestion: { question: "Q", spine: null, say: null, bankKey: "bank-screen" } }));
    expect(screen.getByText("Not in your bank")).toBeTruthy();
    cleanup();
    renderRow(asked("c", { warnings: ["low_match"] }));
    expect(screen.getByText("Check this match")).toBeTruthy();
  });

  it("A, R and E act on the focused row only, and not with a modifier", () => {
    const h = renderRow(asked("d"));
    const row = screen.getByRole("listitem");
    fireEvent.keyDown(row, { key: "a" });
    fireEvent.keyDown(row, { key: "r" });
    fireEvent.keyDown(row, { key: "e" });
    fireEvent.keyDown(row, { key: "a", metaKey: true });
    expect(h.onDecide.mock.calls).toEqual([["accept"], ["reject"]]);
    expect(h.onEdit).toHaveBeenCalledTimes(1);
    // A key pressed on a button inside the row is the button's, not the row's.
    fireEvent.keyDown(screen.getByRole("button", { name: "Accept" }), { key: "r" });
    expect(h.onDecide).toHaveBeenCalledTimes(2);
  });

  it("keeps Accept, Reject and Edit as tab-order buttons with pressed state", () => {
    renderRow(asked("e", { status: "accepted" }));
    const accept = screen.getByRole("button", { name: "Accept" });
    expect(accept.getAttribute("aria-pressed")).toBe("true");
    expect(screen.getByRole("button", { name: "Reject" }).getAttribute("aria-pressed")).toBe("false");
    expect(screen.getByRole("button", { name: "Edit" })).toBeTruthy();
    expect(accept.getAttribute("tabindex")).not.toBe("-1");
  });

  it("an applied row has no decision buttons", () => {
    renderRow(asked("f", { status: "accepted", applied: true }));
    expect(screen.queryByRole("button", { name: "Accept" })).toBeNull();
    expect(screen.getAllByText("Applied").length).toBeGreaterThan(0);
  });
});

function screenFor(views: SuggestionView[]) {
  return render(screenTree(views));
}

function screenTree(views: SuggestionView[]) {
  const groups: ReviewGroup[] = [
    { kind: "asked", title: "What they asked", help: "", rows: views.map((view) => ({ view, model: rowModel(view, ctx) })) },
  ];
  return (
    <LiveAnnouncerProvider>
      <Toaster />
      <ReviewScreen
        debriefId={DEBRIEF}
        slug="design-lead"
        stage={{ id: "s1", label: "Recruiter screen" }}
        stageOptions={[{ id: "s1", label: "Recruiter screen" }]}
        occurredAt="2026-12-01T15:00:00.000Z"
        ratingLine={null}
        sourceLabel="Your quick form"
        documentLabel="Debrief, version 1"
        groups={groups}
        editCtx={{ questions: [], banks: [], moveTargets: [], defaultBankKey: null }}
        stageLabels={{}}
        note={null}
      />
    </LiveAnnouncerProvider>
  );
}

describe("ReviewScreen apply bar", () => {
  beforeEach(() => {
    vi.mocked(decideSuggestionAction).mockResolvedValue({ ok: true, data: null } as never);
  });

  it("counts accepted rows into the Apply label and is disabled at zero", async () => {
    screenFor([asked("a"), asked("b", { status: "accepted" })]);
    expect(screen.getByRole("button", { name: "Apply 1 change" })).toBeTruthy();
    expect(screen.getByText("1 accepted, 1 not decided")).toBeTruthy();
    const first = screen.getAllByRole("listitem")[0];
    await act(async () => {
      fireEvent.click(within(first).getByRole("button", { name: "Accept" }));
    });
    expect(screen.getByRole("button", { name: "Apply 2 changes" })).toBeTruthy();
    expect(decideSuggestionAction).toHaveBeenCalledWith(DEBRIEF, "a", "accept");
    // Pressing Accept again takes the decision back.
    await act(async () => {
      fireEvent.click(within(first).getByRole("button", { name: "Accept" }));
    });
    expect(decideSuggestionAction).toHaveBeenLastCalledWith(DEBRIEF, "a", "reset");
  });

  it("takes a second press while the first decision saves, and the last press shows", async () => {
    vi.mocked(decideSuggestionAction).mockReturnValue(new Promise(() => {}) as never);
    screenFor([asked("a")]);
    await act(async () => {
      fireEvent.click(screen.getByRole("button", { name: "Accept" }));
    });
    await act(async () => {
      fireEvent.click(screen.getByRole("button", { name: "Reject" }));
    });
    expect(vi.mocked(decideSuggestionAction).mock.calls.map((c) => c[2])).toEqual(["accept", "reject"]);
    expect(screen.getByRole("button", { name: "Reject" }).getAttribute("aria-pressed")).toBe("true");
  });

  it("locks the rows while Apply runs and keeps focus on the pressed button", async () => {
    vi.mocked(applyDebriefAction).mockReturnValue(new Promise(() => {}) as never);
    screenFor([asked("a", { status: "accepted" })]);
    const accept = screen.getByRole("button", { name: "Accept" });
    await act(async () => {
      fireEvent.click(screen.getByRole("button", { name: "Apply 1 change" }));
    });
    expect(accept.getAttribute("aria-disabled")).toBe("true");
    accept.focus();
    fireEvent.click(accept);
    expect(document.activeElement).toBe(accept);
    expect(decideSuggestionAction).not.toHaveBeenCalled();
  });

  it("drops the optimistic status once the server reports a new one", async () => {
    const { rerender } = screenFor([asked("a")]);
    await act(async () => {
      fireEvent.click(screen.getByRole("button", { name: "Accept" }));
    });
    expect(screen.getByRole("button", { name: "Accept" }).getAttribute("aria-pressed")).toBe("true");
    // A later refresh says the row was superseded elsewhere: the server wins.
    const superseded = asked("a", { status: "superseded" });
    rerender(screenTree([superseded]));
    expect(screen.getByRole("button", { name: "Accept" }).getAttribute("aria-pressed")).toBe("false");
  });

  it("is disabled when nothing is accepted", () => {
    screenFor([asked("a")]);
    expect((screen.getByRole("button", { name: "Apply 0 changes" }) as HTMLButtonElement).disabled).toBe(true);
  });

  it("applies, shows the banner and announces the count", async () => {
    const views = Array.from({ length: 6 }, (_, i) => asked(`r${i}`, { status: "accepted" }));
    vi.mocked(applyDebriefAction).mockResolvedValue({
      ok: true,
      data: {
        counts: { marks: 6, asked: 6, newQuestions: 0, library: 0, followUps: 0, notes: 0, moves: 0, closes: 0 },
        skipped: [],
        nextActionSet: false,
        added: [],
        slug: "design-lead",
      },
    } as never);
    screenFor(views);
    await act(async () => {
      fireEvent.click(screen.getByRole("button", { name: "Apply 6 changes" }));
    });
    expect(applyDebriefAction).toHaveBeenCalledWith(DEBRIEF);
    // The announcer waits a moment so a screen reader hears a fresh message.
    await act(async () => {
      await new Promise((r) => setTimeout(r, 80));
    });
    expect(screen.getByRole("status").textContent).toBe("Applied 6 changes");
    expect(screen.getAllByText("Applied 6 changes").length).toBeGreaterThanOrEqual(2);
    expect(screen.getByText("6 marks changed.")).toBeTruthy();
  });
});
