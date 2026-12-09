// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from "vitest";
import { act, cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import { QuickForm } from "@/components/debrief/quick-form";
import type { BankQuestion, EntryStage } from "@/lib/debrief/entry";

vi.mock("next/navigation", () => ({ useRouter: () => ({ refresh: vi.fn(), push: vi.fn() }) }));
vi.mock("@/app/(app)/jobs/[slug]/debrief/actions", () => ({ saveDebriefAction: vi.fn() }));

const JOB = "11111111-1111-4111-8111-111111111111";
const stages: EntryStage[] = [{ id: "st1", label: "Recruiter screen", kind: "recruiter_screen", scheduledAt: new Date("2026-12-01T15:00:00Z") }];
const questions: BankQuestion[] = [
  { bankKey: "b1", bankTitle: "Screen", section: "Warm-up", number: 1, question: "Tell me about yourself.", questionKey: "q1" },
  // Same number in another section: each must still be its own option.
  { bankKey: "b1", bankTitle: "Screen", section: "Craft", number: 1, question: "Walk me through a launch.", questionKey: "q2" },
];

function renderForm() {
  return render(<QuickForm opportunityId={JOB} slug="design-lead" stages={stages} stageId={null} questions={questions} />);
}

afterEach(() => {
  cleanup();
  vi.clearAllMocks();
});

describe("QuickForm", () => {
  it("rates with a radio group from 1 Rough to 5 Great", () => {
    renderForm();
    const group = screen.getByRole("group", { name: "How it went" });
    const radios = within(group).getAllByRole("radio");
    expect(radios).toHaveLength(5);
    expect(radios[0].closest("label")?.textContent).toBe("1Rough");
    expect(radios[4].closest("label")?.textContent).toBe("5Great");
  });

  it("groups bank questions by section and gives picked and typed questions Held, Wobbled and Missed", () => {
    renderForm();
    const pick = screen.getByLabelText("Pick a question from your bank") as HTMLSelectElement;
    expect([...pick.querySelectorAll("optgroup")].map((g) => g.label)).toEqual(["Screen: Warm-up", "Screen: Craft"]);
    fireEvent.change(pick, { target: { value: "1" } });
    fireEvent.click(screen.getByRole("button", { name: "Add" }));
    expect(screen.getByText("Walk me through a launch.")).toBeTruthy();
    expect(screen.getByText("Question 1 in Screen")).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "Add a question they asked" }));
    const outcomeGroups = screen.getAllByRole("group", { name: /^How it went: / });
    expect(outcomeGroups).toHaveLength(2);
    for (const g of outcomeGroups) {
      expect(within(g).getAllByRole("radio").map((r) => r.closest("label")?.textContent)).toEqual(["Held", "Wobbled", "Missed"]);
    }
  });

  it("stops at six follow-ups and says why", () => {
    renderForm();
    const add = screen.getByRole("button", { name: "Add a follow-up" }) as HTMLButtonElement;
    for (let i = 0; i < 6; i++) fireEvent.click(add);
    expect(screen.getAllByLabelText("What you promised")).toHaveLength(6);
    expect(add.disabled).toBe(true);
    expect(screen.getByText("Six follow-ups at most.")).toBeTruthy();
  });

  it("reads a .vtt file into the box and refuses one over 1 MiB", async () => {
    renderForm();
    const box = screen.getByLabelText("Transcript or notes") as HTMLTextAreaElement;
    const input = screen.getByLabelText(/Choose a file/) as HTMLInputElement;
    const vtt = new File(["WEBVTT\n\n00:00.000 --> 00:02.000\nHello"], "call.vtt", { type: "text/vtt" });
    await act(async () => {
      fireEvent.change(input, { target: { files: [vtt] } });
    });
    expect(box.value).toContain("WEBVTT");
    const big = new File(["x".repeat(1024 * 1024 + 1)], "big.txt", { type: "text/plain" });
    await act(async () => {
      fireEvent.change(input, { target: { files: [big] } });
    });
    expect(screen.getByText("That file is over 1 MiB. Paste the part you need instead.")).toBeTruthy();
  });

  it("an empty submit shows the message and moves focus to it", async () => {
    renderForm();
    await act(async () => {
      fireEvent.click(screen.getByRole("button", { name: "Save debrief" }));
    });
    const alert = screen.getByRole("alert");
    expect(alert.textContent).toBe("Fill in the form or paste some text first.");
    expect(document.activeElement).toBe(alert);
  });
});
