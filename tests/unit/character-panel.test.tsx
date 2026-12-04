// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from "vitest";
import { act, cleanup, render, screen } from "@testing-library/react";
import { CharacterPanel, type SheetView } from "@/components/settings/character-panel";

const refresh = vi.fn();
vi.mock("next/navigation", () => ({ useRouter: () => ({ refresh }) }));
vi.mock("@/app/(app)/settings/character/actions", () => ({
  acceptCharactersAction: vi.fn(),
  redoCharacterAction: vi.fn(),
  removeCharacterAction: vi.fn(),
}));
vi.mock("sonner", () => ({ toast: { error: vi.fn() } }));

afterEach(() => {
  cleanup();
  vi.useRealTimers();
  refresh.mockReset();
});

const sheet = (family: SheetView["family"], over: Partial<SheetView> = {}): SheetView => ({
  family,
  label: family,
  note: null,
  status: "done",
  version: 1,
  stale: false,
  startedAt: 1,
  ...over,
});

describe("CharacterPanel", () => {
  it("hides Redo for a fresh pending sheet and shows it for a stale one", () => {
    const { unmount } = render(
      <CharacterPanel sheets={[sheet("card", { status: "pending", version: null })]} hasPhoto accepted={false} />,
    );
    expect(screen.queryByRole("button", { name: /^Redo/ })).toBeNull();
    unmount();
    render(
      <CharacterPanel
        sheets={[sheet("card", { status: "pending", version: null, stale: true })]}
        hasPhoto
        accepted={false}
      />,
    );
    expect(screen.getByRole("button", { name: /^Redo/ })).toBeTruthy();
  });

  it("says so when polling stops while a sheet is still pending", () => {
    vi.useFakeTimers();
    render(<CharacterPanel sheets={[sheet("card", { status: "pending", version: null })]} hasPhoto accepted={false} />);
    expect(screen.queryByText("Still drawing. Reload to check again.")).toBeNull();
    act(() => {
      vi.advanceTimersByTime(3_000 * 125);
    });
    expect(screen.getByText("Still drawing. Reload to check again.")).toBeTruthy();
  });

  it("says near Remove my character that job pictures already drawn are kept", () => {
    const { container } = render(<CharacterPanel sheets={[]} hasPhoto accepted />);
    expect(container.querySelector('[data-testid="character-remove-note"]')?.textContent).toBe(
      "Job pictures already drawn are kept. You can redraw them from each job.",
    );
  });
});
