// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from "vitest";
import { act, fireEvent, render, screen } from "@testing-library/react";
import { LiveAnnouncerProvider } from "@/components/live-announcer";
import { FailedRow, GenerationWarnings } from "@/components/generate/failed-row";
import { PendingRow } from "@/components/generate/pending-row";
import type { GenerationView } from "@/lib/generate/status";

vi.mock("@/app/(app)/jobs/[slug]/generate-actions", () => ({
  retryGenerationAction: vi.fn(),
  startGenerationAction: vi.fn(),
  listGenerationsAction: vi.fn(),
}));

const view = (over: Partial<GenerationView> = {}): GenerationView => ({
  id: "g1", task: "tailored_cv", status: "running", startedAt: new Date(), finishedAt: null, errorCode: null, message: null,
  warnings: [], artifactKey: null, version: null, fromNote: null, stageId: null, credits: 0, ...over,
});

afterEach(() => vi.useRealTimers());

describe("PendingRow", () => {
  it("reads Writing your CV with a counting second figure, as a status", () => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date("2026-11-22T10:00:10Z"));
    render(<PendingRow view={view({ startedAt: new Date("2026-11-22T10:00:00Z") })} />);
    const status = screen.getByRole("status");
    expect(status.textContent).toBe("Writing your CV · 10 s");
    act(() => {
      vi.advanceTimersByTime(3000);
    });
    expect(screen.getByRole("status").textContent).toBe("Writing your CV · 13 s");
  });

  it("uses the task's own word", () => {
    for (const [task, word] of [["fit_brief", "fit brief"], ["cover_letter", "cover letter"], ["question_bank", "question bank"]] as const) {
      const { unmount } = render(<PendingRow view={view({ task })} />);
      expect(screen.getByRole("status").textContent).toContain(`Writing your ${word}`);
      unmount();
    }
  });
});

describe("FailedRow", () => {
  it("shows the run's message and retries through the action", async () => {
    const retry = vi.fn(async () => ({ ok: true as const, data: { generationId: "g2", reused: false, credits: 0 } }));
    const onRetried = vi.fn();
    render(
      <LiveAnnouncerProvider>
        <FailedRow view={view({ status: "failed", errorCode: "ai_timeout", message: "The model took too long to answer. Try again." })} retry={retry} onRetried={onRetried} />
      </LiveAnnouncerProvider>,
    );
    expect(screen.getByText(/The model took too long to answer/)).toBeTruthy();
    await act(async () => {
      fireEvent.click(screen.getByRole("button", { name: "Try again" }));
    });
    expect(retry).toHaveBeenCalledWith("g1");
    expect(onRetried).toHaveBeenCalledTimes(1);
  });

  it("shows a refusal under the button", async () => {
    const retry = vi.fn(async () => ({ ok: false as const, code: "busy" as const, message: "Two documents are already being written." }));
    render(
      <LiveAnnouncerProvider>
        <FailedRow view={view({ status: "failed", errorCode: "ai_error", message: "x" })} retry={retry} />
      </LiveAnnouncerProvider>,
    );
    await act(async () => {
      fireEvent.click(screen.getByRole("button", { name: "Try again" }));
    });
    expect(screen.getByRole("alert").textContent).toBe("Two documents are already being written.");
  });
});

describe("GenerationWarnings", () => {
  it("writes a check line for each warning", () => {
    render(
      <GenerationWarnings
        warnings={[
          { code: "cv_company_not_in_resume", detail: "Northwind Labs" },
          { code: "letter_too_long", detail: "412 words" },
        ]}
      />,
    );
    expect(screen.getByText("Check: Northwind Labs is not in your resume.")).toBeTruthy();
    expect(screen.getByText("Check: this letter is 412 words, over the 350 word guide.")).toBeTruthy();
  });

  it("renders nothing when there are none", () => {
    const { container } = render(<GenerationWarnings warnings={[]} />);
    expect(container.textContent).toBe("");
  });
});
