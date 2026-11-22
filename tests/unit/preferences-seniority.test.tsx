// @vitest-environment jsdom
import { describe, expect, it, vi } from "vitest";
import { act, fireEvent, render, screen } from "@testing-library/react";
import { LiveAnnouncerProvider } from "@/components/live-announcer";
import { savePreferencesAction } from "@/app/(app)/preferences/actions";
import { PreferencesForm } from "@/components/preferences/preferences-form";
import { DEFAULT_PREFERENCES, type Preferences } from "@/lib/preferences/schema";

vi.mock("@/app/(app)/preferences/actions", () => ({ savePreferencesAction: vi.fn() }));
vi.mock("sonner", () => ({ toast: { success: vi.fn(), error: vi.fn() } }));

const levels = [
  { value: "junior", label: "Entry" },
  { value: "mid", label: "Mid level" },
] as const;

function renderForm(seniority: Preferences["seniority"]) {
  return render(
    <LiveAnnouncerProvider>
      <PreferencesForm preferences={{ ...DEFAULT_PREFERENCES, seniority }} levels={[...levels]} />
    </LiveAnnouncerProvider>,
  );
}

function seniorityToggles(): HTMLElement[] {
  const group = screen.getByRole("group", { name: "Seniority" });
  return Array.from(group.querySelectorAll("button"));
}

describe("Preferences seniority with a pack list", () => {
  it("a stored value outside the pack's list still shows, checked", () => {
    renderForm(["mid", "lead"]);
    const toggles = seniorityToggles();
    expect(toggles.map((el) => el.textContent)).toEqual(["Entry", "Mid level", "Lead"]);
    const lead = screen.getByRole("button", { name: "Lead" });
    expect(lead.getAttribute("aria-pressed")).toBe("true");
  });

  it("unchecking an outside value removes it on save", async () => {
    vi.mocked(savePreferencesAction).mockResolvedValue({ ok: true } as never);
    const { container } = renderForm(["mid", "lead"]);
    fireEvent.click(screen.getByRole("button", { name: "Lead" }));
    const hidden = Array.from(container.querySelectorAll('input[name="seniority"]')).map((el) => (el as HTMLInputElement).value);
    expect(hidden).toEqual(["mid"]);
    await act(async () => {
      fireEvent.click(screen.getByRole("button", { name: "Save preferences" }));
    });
  });
});
