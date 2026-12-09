// @vitest-environment jsdom
import { beforeEach, describe, expect, it, vi } from "vitest";
import { act, fireEvent, render, screen } from "@testing-library/react";
import { LiveAnnouncerProvider } from "@/components/live-announcer";
import { ResumeStep } from "@/components/onboarding/resume-step";
import { ReviewStep } from "@/components/onboarding/review-step";
import { JobsStep } from "@/components/onboarding/jobs-step";
import type { ResumeDraft } from "@/lib/onboarding/draft-types";

const push = vi.fn();
vi.mock("next/navigation", () => ({
  useRouter: () => ({ push, replace: vi.fn() }),
  usePathname: () => "/welcome",
}));

beforeEach(() => push.mockReset());

const draft = (overrides: Partial<ResumeDraft> = {}): ResumeDraft => ({
  extractedText: "Extracted text for Riley Example",
  cleanedMd: "# Riley Example\n\nCleaned text",
  headline: "Product designer in Montreal",
  suggestions: { titles: ["Product Designer"], seniority: ["senior"], locations: ["Montreal"], workModes: ["hybrid"] },
  shown: "cleaned",
  reason: null,
  coverage: 1,
  ...overrides,
});

function renderReview(d: ResumeDraft, action = vi.fn(async () => undefined)) {
  render(
    <LiveAnnouncerProvider>
      <ReviewStep draft={d} generationId="11111111-1111-4111-8111-111111111111" timezone="UTC" action={action} onDiscard={async () => {}} />
    </LiveAnnouncerProvider>,
  );
  return action;
}

describe("ResumeStep", () => {
  it("offers a file button, a labelled paste box and a skip control", () => {
    render(
      <LiveAnnouncerProvider>
        <ResumeStep skipHref="/welcome?step=jobs" upload={vi.fn()} />
      </LiveAnnouncerProvider>,
    );
    expect(screen.getByRole("button", { name: "Choose a file" })).toBeTruthy();
    expect(screen.getByLabelText("Paste your resume")).toBeTruthy();
    expect(screen.getByRole("link", { name: "Skip for now" }).getAttribute("href")).toBe("/welcome?step=jobs");
    const input = screen.getByTestId("resume-file") as HTMLInputElement;
    expect(input.accept).toBe(".pdf,.docx,.md,.txt");
  });

  it("shows the message under the paste box and moves focus to it on an error", async () => {
    const upload = vi.fn(async () => ({
      ok: false as const,
      code: "upload_no_text",
      message: "This PDF has no text we can read. Paste your resume instead.",
    }));
    render(
      <LiveAnnouncerProvider>
        <ResumeStep skipHref="/welcome?step=jobs" upload={upload} />
      </LiveAnnouncerProvider>,
    );
    const input = screen.getByTestId("resume-file") as HTMLInputElement;
    const file = new File(["%PDF-"], "scan.pdf", { type: "application/pdf" });
    await act(async () => {
      fireEvent.change(input, { target: { files: [file] } });
    });
    const alert = await screen.findByRole("alert");
    expect(alert.textContent).toBe("This PDF has no text we can read. Paste your resume instead.");
    const paste = screen.getByLabelText("Paste your resume");
    expect(document.activeElement).toBe(paste);
    expect(paste.getAttribute("aria-describedby")).toBe(alert.id);
  });

  it("sends pasted text and goes to the review step", async () => {
    const upload = vi.fn(async () => ({ ok: true as const, generationId: "gen-1" }));
    render(
      <LiveAnnouncerProvider>
        <ResumeStep skipHref="/welcome?step=jobs" upload={upload} />
      </LiveAnnouncerProvider>,
    );
    fireEvent.change(screen.getByLabelText("Paste your resume"), { target: { value: "Riley Example, designer" } });
    await act(async () => {
      fireEvent.click(screen.getByRole("button", { name: "Continue" }));
    });
    expect(upload).toHaveBeenCalledWith("Riley Example, designer");
    expect(push).toHaveBeenCalledWith("/welcome?draft=gen-1");
  });

  it("says it is the first of two steps", () => {
    render(
      <LiveAnnouncerProvider>
        <ResumeStep skipHref="/welcome?step=jobs" upload={vi.fn()} />
      </LiveAnnouncerProvider>,
    );
    expect(screen.getByText("Step 1 of 2")).toBeTruthy();
  });
});

describe("JobsStep", () => {
  const levels = [
    { value: "mid" as const, label: "Mid" },
    { value: "senior" as const, label: "Senior" },
  ];
  const empty = { titles: [], seniority: [], locations: [], workModes: [] };

  it("asks for titles, seniority, locations and work modes, with skip and save", () => {
    render(
      <LiveAnnouncerProvider>
        <JobsStep initial={empty} levels={levels} action={vi.fn(async () => undefined)} onSkip={async () => {}} />
      </LiveAnnouncerProvider>,
    );
    expect(screen.getByRole("heading", { name: "What jobs are you after?" })).toBeTruthy();
    expect(screen.getByLabelText("Job titles")).toBeTruthy();
    expect(screen.getByLabelText("Locations")).toBeTruthy();
    expect(screen.getByRole("group", { name: "Seniority" })).toBeTruthy();
    expect(screen.getByRole("group", { name: "Work modes" })).toBeTruthy();
    expect(screen.getByRole("button", { name: "Save and continue" })).toBeTruthy();
    expect(screen.getByRole("button", { name: "Skip for now" })).toBeTruthy();
  });

  it("submits the picked levels and work modes and the stored lists", async () => {
    const action = vi.fn(async () => undefined);
    render(
      <LiveAnnouncerProvider>
        <JobsStep initial={{ ...empty, titles: ["Designer"], locations: ["Toronto"] }} levels={levels} action={action} onSkip={async () => {}} />
      </LiveAnnouncerProvider>,
    );
    fireEvent.click(screen.getByRole("button", { name: "Senior" }));
    fireEvent.click(screen.getByRole("button", { name: "Remote" }));
    await act(async () => {
      fireEvent.submit(screen.getByRole("button", { name: "Save and continue" }).closest("form")!);
    });
    expect(action).toHaveBeenCalledTimes(1);
    const data = (action.mock.calls[0] as unknown as [unknown, FormData])[1];
    expect(data.getAll("titles")).toEqual(["Designer"]);
    expect(data.getAll("locations")).toEqual(["Toronto"]);
    expect(data.getAll("seniority")).toEqual(["senior"]);
    expect(data.getAll("workModes")).toEqual(["remote"]);
  });

  it("skips through the action it was given", async () => {
    const onSkip = vi.fn(async () => {});
    render(
      <LiveAnnouncerProvider>
        <JobsStep initial={empty} levels={levels} action={vi.fn(async () => undefined)} onSkip={onSkip} />
      </LiveAnnouncerProvider>,
    );
    await act(async () => {
      fireEvent.click(screen.getByRole("button", { name: "Skip for now" }));
    });
    expect(onSkip).toHaveBeenCalledTimes(1);
  });
});

describe("ReviewStep", () => {
  it("shows the text, headline with a counter, one chip per suggestion and Save profile", () => {
    renderReview(draft());
    expect((screen.getByLabelText("Resume") as HTMLTextAreaElement).value).toContain("Cleaned text");
    expect((screen.getByLabelText("Headline") as HTMLInputElement).value).toBe("Product designer in Montreal");
    expect(screen.getByText("28 of 200 characters")).toBeTruthy();
    expect(screen.getByRole("button", { name: "Remove Product Designer" })).toBeTruthy();
    expect(screen.getByRole("button", { name: "Remove senior" })).toBeTruthy();
    expect(screen.getByRole("button", { name: "Remove Montreal" })).toBeTruthy();
    expect(screen.getByRole("button", { name: "Remove hybrid" })).toBeTruthy();
    expect(screen.getByRole("button", { name: "Save profile" })).toBeTruthy();
    expect(screen.queryByRole("button", { name: "Use the cleaned-up version" })).toBeNull();
  });

  it("offers the cleaned-up version when the extracted text is shown, and swaps on click", () => {
    renderReview(draft({ shown: "extracted", reason: "coverage", coverage: 0.5 }));
    const area = screen.getByLabelText("Resume") as HTMLTextAreaElement;
    expect(area.value).toBe("Extracted text for Riley Example");
    fireEvent.click(screen.getByRole("button", { name: "Use the cleaned-up version" }));
    expect((screen.getByLabelText("Resume") as HTMLTextAreaElement).value).toContain("Cleaned text");
    expect(screen.queryByRole("button", { name: "Use the cleaned-up version" })).toBeNull();
  });

  it("does not offer a cleaned-up version when none exists", () => {
    renderReview(draft({ shown: "extracted", reason: "ai_off", cleanedMd: null, headline: null, coverage: null }));
    expect(screen.queryByRole("button", { name: "Use the cleaned-up version" })).toBeNull();
  });

  it("says in one line that nothing was suggested when AI is off", () => {
    renderReview(draft({ shown: "extracted", reason: "ai_off", cleanedMd: null, headline: null, coverage: null }));
    expect(screen.getByText(/read from your file/i).textContent).toMatch(/nothing was suggested/);
  });

  it("submits the form with the chips and the generation id", async () => {
    const action = vi.fn(async () => undefined);
    renderReview(draft(), action);
    await act(async () => {
      fireEvent.submit(screen.getByRole("button", { name: "Save profile" }).closest("form")!);
    });
    expect(action).toHaveBeenCalledTimes(1);
    const formData = (action.mock.calls[0] as unknown as [unknown, FormData])[1];
    expect(formData.get("generationId")).toBe("11111111-1111-4111-8111-111111111111");
    expect(formData.getAll("titles")).toEqual(["Product Designer"]);
    expect(formData.getAll("workModes")).toEqual(["hybrid"]);
    expect(String(formData.get("resumeMd"))).toContain("Cleaned text");
  });
});
