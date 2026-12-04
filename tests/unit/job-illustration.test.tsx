// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { act, cleanup, fireEvent, render, screen } from "@testing-library/react";
import { Toaster } from "sonner";
import { LiveAnnouncerProvider } from "@/components/live-announcer";
import { JobIllustration, IllustrationMenuItems } from "@/components/job/job-illustration";
import { DropdownMenu, DropdownMenuContent } from "@/components/ui/dropdown-menu";
import {
  makeDefaultStyleAction,
  newSceneAction,
  redrawIllustrationAction,
  setIllustrationStyleAction,
} from "@/app/(app)/jobs/[slug]/actions";
import type { Scene } from "@/lib/illustrate/scene";

const refresh = vi.fn();
vi.mock("next/navigation", () => ({ useRouter: () => ({ refresh }) }));
vi.mock("@/app/(app)/jobs/[slug]/actions", () => ({
  setIllustrationStyleAction: vi.fn(),
  makeDefaultStyleAction: vi.fn(),
  redrawIllustrationAction: vi.fn(),
  newSceneAction: vi.fn(),
}));

const scene: Scene = {
  place: "a grassy hill",
  metaphor: "a designer sketching on a giant robot's palm",
  scale: "small",
  palette: ["#c2410c", "#44403c", "#f5f5f4"],
  mood: "warm",
  outfit: "apron",
  props: "none",
};

type Props = Partial<React.ComponentProps<typeof JobIllustration>>;

function band(props: Props = {}) {
  return render(
    <LiveAnnouncerProvider>
      <Toaster />
      <JobIllustration
        opportunityId="opp-1"
        opportunitySlug="acme-designer"
        style="card"
        status="done"
        imageVersion={1700000000000}
        scene={scene}
        companyName="Acme"
        {...props}
      >
        <h1>Product Designer</h1>
      </JobIllustration>
    </LiveAnnouncerProvider>,
  );
}

beforeEach(() => {
  refresh.mockReset();
  vi.mocked(setIllustrationStyleAction).mockReset().mockResolvedValue({ ok: true, data: { status: "pending" } });
});
afterEach(() => {
  cleanup();
  vi.useRealTimers();
});

describe("JobIllustration", () => {
  it("shows the image for a done row, with the style and version in its address", () => {
    band();
    const img = screen.getByRole("img");
    expect(img.getAttribute("src")).toMatch(/\/jobs\/acme-designer\/illustration\?style=card&v=1700000000000$/);
    expect(img.getAttribute("alt")).toBe(`Illustration: ${scene.metaphor}`);
    expect(screen.queryByText("Drawing")).toBeNull();
  });

  it("gives the image an empty alt text when there is no scene", () => {
    band({ scene: null });
    expect(screen.getByRole("presentation").getAttribute("alt")).toBe("");
  });

  it("shows the fallback band and Drawing while a row is pending", () => {
    band({ status: "pending", imageVersion: null });
    expect(screen.queryByRole("img")).toBeNull();
    expect(screen.getByTestId("fallback-band")).toBeTruthy();
    expect(screen.getByText("Drawing")).toBeTruthy();
  });

  it("shows the fallback band and no Drawing note after a failure", () => {
    band({ status: "failed", imageVersion: null });
    expect(screen.getByTestId("fallback-band")).toBeTruthy();
    expect(screen.queryByText("Drawing")).toBeNull();
  });

  it("shows the fallback band and no Drawing note when there is no row (illustrations off)", () => {
    band({ status: null, imageVersion: null, scene: null });
    expect(screen.getByTestId("fallback-band")).toBeTruthy();
    expect(screen.queryByText("Drawing")).toBeNull();
  });

  it("falls back to the band when the image fails to load", () => {
    band();
    fireEvent.error(screen.getByRole("img"));
    expect(screen.queryByRole("img")).toBeNull();
    expect(screen.getByTestId("fallback-band")).toBeTruthy();
  });

  it("renders the header content inside the title card", () => {
    band();
    const card = screen.getByTestId("job-title-card");
    expect(card.querySelector("h1")?.textContent).toBe("Product Designer");
  });

  it("offers the five styles and marks the selected one as pressed", () => {
    band({ style: "comic" });
    const names = ["Storybook card", "Comic panel", "GPT generic", "Editorial collage", "Surrealist"];
    for (const name of names) expect(screen.getByRole("button", { name })).toBeTruthy();
    expect(screen.getByRole("button", { name: "Comic panel" }).getAttribute("aria-pressed")).toBe("true");
    expect(screen.getByRole("button", { name: "Storybook card" }).getAttribute("aria-pressed")).toBe("false");
    // The pressed look is a solid fill, not the faint hover tint every toggle has.
    const pressedClass = screen.getByRole("button", { name: "Comic panel" }).className;
    expect(pressedClass).toContain("aria-pressed:bg-foreground");
    expect(pressedClass).toContain("aria-pressed:text-background");
  });

  it("saves the picked style and refreshes the page", async () => {
    band();
    await act(async () => {
      fireEvent.click(screen.getByRole("button", { name: "Comic panel" }));
    });
    expect(setIllustrationStyleAction).toHaveBeenCalledWith("opp-1", "comic");
    expect(refresh).toHaveBeenCalled();
  });

  it("does nothing when the selected style is clicked again", async () => {
    band();
    await act(async () => {
      fireEvent.click(screen.getByRole("button", { name: "Storybook card" }));
    });
    expect(setIllustrationStyleAction).not.toHaveBeenCalled();
  });

  it("polls with router.refresh every 5 seconds while pending, then stops after 6 minutes", () => {
    vi.useFakeTimers();
    band({ status: "pending", imageVersion: null });
    expect(refresh).not.toHaveBeenCalled();
    act(() => {
      vi.advanceTimersByTime(5_000);
    });
    expect(refresh).toHaveBeenCalledTimes(1);
    act(() => {
      vi.advanceTimersByTime(355_000);
    });
    expect(refresh).toHaveBeenCalledTimes(72);
    act(() => {
      vi.advanceTimersByTime(60_000);
    });
    expect(refresh).toHaveBeenCalledTimes(72);
  });

  it("says so when polling stops while the drawing is still pending", () => {
    vi.useFakeTimers();
    band({ status: "pending", imageVersion: null });
    expect(screen.queryByText("Still drawing. Reload to check again.")).toBeNull();
    act(() => {
      vi.advanceTimersByTime(370_000);
    });
    expect(screen.getByText("Still drawing. Reload to check again.")).toBeTruthy();
  });

  it("restarts polling and clears the gave-up note when a new run takes over a pending row", () => {
    vi.useFakeTimers();
    const view = (startedAt: number) => (
      <LiveAnnouncerProvider>
        <JobIllustration
          opportunityId="opp-1"
          opportunitySlug="acme-designer"
          style="card"
          status="pending"
          startedAt={startedAt}
          imageVersion={null}
          scene={scene}
          companyName="Acme"
        >
          <h1>Product Designer</h1>
        </JobIllustration>
      </LiveAnnouncerProvider>
    );
    const { rerender } = render(view(1000));
    act(() => {
      vi.advanceTimersByTime(370_000);
    });
    expect(screen.getByText("Still drawing. Reload to check again.")).toBeTruthy();
    const before = refresh.mock.calls.length;
    rerender(view(2000));
    expect(screen.queryByText("Still drawing. Reload to check again.")).toBeNull();
    act(() => {
      vi.advanceTimersByTime(5_000);
    });
    expect(refresh.mock.calls.length).toBe(before + 1);
  });

  it("keeps showing the last image while a redraw is pending", () => {
    band({ status: "pending", startedAt: 5, imageVersion: 1700000000000 });
    expect(screen.getByRole("img").getAttribute("src")).toMatch(/v=1700000000000$/);
    expect(screen.getByText("Drawing")).toBeTruthy();
  });

  it("does not poll when the row is done, failed or missing", () => {
    vi.useFakeTimers();
    for (const status of ["done", "failed", null] as const) {
      const { unmount } = band({ status });
      act(() => {
        vi.advanceTimersByTime(30_000);
      });
      unmount();
    }
    expect(refresh).not.toHaveBeenCalled();
  });
});

describe("IllustrationMenuItems", () => {
  function menu(props: Partial<React.ComponentProps<typeof IllustrationMenuItems>> = {}) {
    return render(
      <LiveAnnouncerProvider>
        <Toaster />
        <DropdownMenu open>
          <DropdownMenuContent>
            <IllustrationMenuItems opportunityId="opp-1" style="comic" status="done" {...props} />
          </DropdownMenuContent>
        </DropdownMenu>
      </LiveAnnouncerProvider>,
    );
  }

  it("lists Redraw, New scene and Make this my default", () => {
    menu();
    for (const name of ["Redraw", "New scene", "Make this my default"]) {
      expect(screen.getByRole("menuitem", { name })).toBeTruthy();
    }
  });

  it("runs Redraw for the shown style and refreshes", async () => {
    vi.mocked(redrawIllustrationAction).mockResolvedValue({ ok: true, data: { status: "pending" } });
    menu();
    await act(async () => {
      fireEvent.click(screen.getByRole("menuitem", { name: "Redraw" }));
    });
    expect(redrawIllustrationAction).toHaveBeenCalledWith("opp-1", "comic");
    expect(refresh).toHaveBeenCalled();
  });

  it("disables Redraw and New scene for a fresh pending drawing, enables them for a stale one", () => {
    const { unmount } = menu({ status: "pending" });
    expect(screen.getByRole("menuitem", { name: "Redraw" }).getAttribute("aria-disabled")).toBe("true");
    expect(screen.getByRole("menuitem", { name: "New scene" }).getAttribute("aria-disabled")).toBe("true");
    unmount();
    menu({ status: "pending", stale: true });
    expect(screen.getByRole("menuitem", { name: "Redraw" }).getAttribute("aria-disabled")).not.toBe("true");
    expect(screen.getByRole("menuitem", { name: "New scene" }).getAttribute("aria-disabled")).not.toBe("true");
  });

  it("runs New scene and refreshes", async () => {
    vi.mocked(newSceneAction).mockResolvedValue({ ok: true, data: { status: "pending" } });
    menu();
    await act(async () => {
      fireEvent.click(screen.getByRole("menuitem", { name: "New scene" }));
    });
    expect(newSceneAction).toHaveBeenCalledWith("opp-1");
    expect(refresh).toHaveBeenCalled();
  });

  it("makes the shown style the default and says so", async () => {
    vi.mocked(makeDefaultStyleAction).mockResolvedValue({ ok: true, data: null });
    menu();
    await act(async () => {
      fireEvent.click(screen.getByRole("menuitem", { name: "Make this my default" }));
    });
    expect(makeDefaultStyleAction).toHaveBeenCalledWith("comic");
    expect(await screen.findByText("Comic panel is now your default style.")).toBeTruthy();
  });

  it("explains when drawing is off instead of failing silently", async () => {
    vi.mocked(newSceneAction).mockResolvedValue({ ok: true, data: { status: "off" } });
    menu();
    await act(async () => {
      fireEvent.click(screen.getByRole("menuitem", { name: "New scene" }));
    });
    expect(await screen.findByText("Drawing is not turned on for this install.")).toBeTruthy();
  });

  it("enables Redraw without a row and disables both drawing items while one is pending", () => {
    const { unmount } = menu({ status: null });
    expect(screen.getByRole("menuitem", { name: "Redraw" }).getAttribute("aria-disabled")).not.toBe("true");
    unmount();
    menu({ status: "pending" });
    expect(screen.getByRole("menuitem", { name: "Redraw" }).getAttribute("aria-disabled")).toBe("true");
    expect(screen.getByRole("menuitem", { name: "New scene" }).getAttribute("aria-disabled")).toBe("true");
  });
});
