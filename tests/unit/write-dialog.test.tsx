// @vitest-environment jsdom
import { describe, expect, it, vi } from "vitest";
import { act, fireEvent, render, screen } from "@testing-library/react";
import { LiveAnnouncerProvider } from "@/components/live-announcer";
import { WriteDialog } from "@/components/generate/write-dialog";
import type { WriteFacts } from "@/lib/generate/facts";

vi.mock("@/app/(app)/jobs/[slug]/generate-actions", () => ({ startGenerationAction: vi.fn() }));

const facts = (over: Partial<WriteFacts> = {}): WriteFacts => ({
  hasResume: true,
  postingCapturedAt: "2026-10-03T12:00:00Z",
  fitBriefVersion: 2,
  versions: { cv: null },
  ...over,
});

async function open(props: Partial<React.ComponentProps<typeof WriteDialog>> = {}) {
  const start = vi.fn(async () => ({ ok: true as const, data: { generationId: "g1", reused: false, credits: 0 } }));
  const onStarted = vi.fn();
  render(
    <LiveAnnouncerProvider>
      <WriteDialog task="tailored_cv" opportunityId="op" documentKey="cv" facts={facts()} onStarted={onStarted} start={start} {...props} />
    </LiveAnnouncerProvider>,
  );
  await act(async () => {
    fireEvent.click(screen.getByRole("button", { name: /^Write / }));
  });
  return { start, onStarted };
}

describe("WriteDialog", () => {
  it("names the inputs and shows a note field with a 500 character limit for a CV", async () => {
    await open();
    expect(screen.getByText("Reads: Your resume, the posting captured 3 Oct, Fit brief version 2.")).toBeTruthy();
    const note = screen.getByLabelText("Note (optional)") as HTMLTextAreaElement;
    expect(note.maxLength).toBe(500);
  });

  it("has no note field for the fit brief and the question bank", async () => {
    await open({ task: "fit_brief", documentKey: "fit-brief" });
    expect(screen.queryByLabelText("Note (optional)")).toBeNull();
  });

  it("says which version it adds when a document exists", async () => {
    await open({ facts: facts({ versions: { cv: 3 } }) });
    expect(screen.getByText("This adds version 4. Your edits to version 3 stay in the list.")).toBeTruthy();
  });

  it("offers to write a fit brief first when none exists, without a credit amount", async () => {
    await open({ facts: facts({ fitBriefVersion: null }) });
    expect(screen.getByRole("button", { name: "Write a fit brief first" })).toBeTruthy();
    expect(screen.queryByText(/credits/)).toBeNull();
  });

  it("starts once with the note, closes and announces", async () => {
    const { start, onStarted } = await open();
    fireEvent.change(screen.getByLabelText("Note (optional)"), { target: { value: " Lead with tracking " } });
    await act(async () => {
      fireEvent.click(screen.getByRole("button", { name: "Start writing" }));
    });
    expect(start).toHaveBeenCalledTimes(1);
    expect(start).toHaveBeenCalledWith({ task: "tailored_cv", opportunityId: "op", stageId: undefined, note: "Lead with tracking" });
    expect(onStarted).toHaveBeenCalledTimes(1);
    expect(screen.queryByRole("dialog")).toBeNull();
    await act(async () => {
      await new Promise((resolve) => setTimeout(resolve, 80));
    });
    expect(screen.getByRole("status").textContent).toBe("Writing your CV");
  });

  it("sends the stage for a question bank", async () => {
    const { start } = await open({ task: "question_bank", documentKey: "questions-hiring-manager", stageId: "st1", stageLabel: "Hiring manager" });
    await act(async () => {
      fireEvent.click(screen.getByRole("button", { name: "Start writing" }));
    });
    expect(start).toHaveBeenCalledWith({ task: "question_bank", opportunityId: "op", stageId: "st1", note: undefined });
  });

  it("starts a fit brief from the first-step button", async () => {
    const { start } = await open({ facts: facts({ fitBriefVersion: null }) });
    await act(async () => {
      fireEvent.click(screen.getByRole("button", { name: "Write a fit brief first" }));
    });
    expect(start).toHaveBeenCalledWith({ task: "fit_brief", opportunityId: "op", stageId: undefined, note: undefined });
  });

  it("keeps the dialog open and shows the message when the run is refused", async () => {
    const start = vi.fn(async () => ({ ok: false as const, code: "busy" as const, message: "Two documents are already being written. Wait for one to finish, then try again." }));
    await open({ start });
    await act(async () => {
      fireEvent.click(screen.getByRole("button", { name: "Start writing" }));
    });
    expect(screen.getByRole("alert").textContent).toContain("Two documents are already being written");
    expect(screen.getByRole("dialog")).toBeTruthy();
  });

  describe("with credits", () => {
    const credits = (over: Partial<import("@/components/credits/write-paywall").CreditsView> = {}) => ({
      remaining: 412,
      plan: "standard" as const,
      periodEnd: "2026-11-14T12:00:00Z",
      billing: true,
      contactEmail: null,
      dailyCap: 150,
      ...over,
    });

    it("shows the cost line and keeps the primary button when the account can pay", async () => {
      await open({ credits: credits() });
      expect(screen.getByText("6 credits, 412 left")).toBeTruthy();
      expect(screen.getByRole("button", { name: "Start writing" })).toBeTruthy();
      expect(screen.queryByText("Out of credits")).toBeNull();
    });

    it("puts the credit amount on the fit brief first button", async () => {
      await open({ facts: facts({ fitBriefVersion: null }), credits: credits() });
      expect(screen.getByRole("button", { name: "Write a fit brief first (4 credits)" })).toBeTruthy();
    });

    it("on a trial with 4 credits replaces the primary button with Upgrade and announces the refusal", async () => {
      await open({ credits: credits({ plan: "trial", remaining: 4, periodEnd: null }) });
      expect(screen.queryByRole("button", { name: "Start writing" })).toBeNull();
      expect(screen.getByText("Out of credits")).toBeTruthy();
      expect(screen.getByRole("link", { name: "Upgrade" }).getAttribute("href")).toBe("/pricing");
      await act(async () => {
        await new Promise((resolve) => setTimeout(resolve, 80));
      });
      expect(screen.getByRole("status").textContent).toContain("out of credits");
    });

    it("on a paid plan says when credits renew and offers Plus on Standard", async () => {
      await open({ credits: credits({ remaining: 4 }) });
      expect(screen.getByText(/Credits renew on/)).toBeTruthy();
      expect(screen.queryByRole("link", { name: "Upgrade" })).toBeNull();
      expect(screen.getByRole("link", { name: "Get Plus" })).toBeTruthy();
    });

    it("with billing off offers no upgrade link", async () => {
      await open({ credits: credits({ plan: "trial", remaining: 0, billing: false, periodEnd: null }) });
      expect(screen.getByText("Out of credits")).toBeTruthy();
      expect(screen.queryByRole("link", { name: "Upgrade" })).toBeNull();
    });

    it("shows the refusal words and announces them when the start is refused", async () => {
      const start = vi.fn(async () => ({ ok: false as const, code: "cap_global" as const, message: "x" }));
      await open({ credits: credits(), start });
      await act(async () => {
        fireEvent.click(screen.getByRole("button", { name: "Start writing" }));
      });
      expect(screen.getByRole("alert").textContent).toBe("Writing is paused for everyone until 00:00 UTC");
    });
  });
});
