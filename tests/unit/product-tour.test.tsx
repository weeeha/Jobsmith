// @vitest-environment jsdom
import { beforeEach, describe, expect, it, vi } from "vitest";
import { act, fireEvent, render, screen } from "@testing-library/react";
import { LiveAnnouncerProvider } from "@/components/live-announcer";
import { ProductTour } from "@/components/onboarding/product-tour";
import { TOUR_STEPS, withoutTourParam } from "@/lib/onboarding/tour";

const replace = vi.fn();
let search = "tour=1";
vi.mock("next/navigation", () => ({
  useRouter: () => ({ push: vi.fn(), replace }),
  usePathname: () => "/board",
  useSearchParams: () => new URLSearchParams(search),
}));

beforeEach(() => {
  replace.mockReset();
  search = "tour=1";
});

function renderTour() {
  render(
    <LiveAnnouncerProvider>
      <ProductTour />
    </LiveAnnouncerProvider>,
  );
}

describe("withoutTourParam", () => {
  it("drops only the tour parameter", () => {
    expect(withoutTourParam("/board", "tour=1")).toBe("/board");
    expect(withoutTourParam("/board", "view=closed&tour=1")).toBe("/board?view=closed");
  });
});

describe("ProductTour", () => {
  it("stays closed without ?tour=1", () => {
    search = "";
    renderTour();
    expect(screen.queryByRole("dialog")).toBeNull();
  });

  it("opens on the first step and walks forward and back", async () => {
    renderTour();
    expect(await screen.findByRole("dialog")).toBeTruthy();
    expect(screen.getByRole("heading", { name: TOUR_STEPS[0]!.title })).toBeTruthy();
    expect(screen.getByText(`Step 1 of ${TOUR_STEPS.length}`)).toBeTruthy();
    expect(screen.queryByRole("button", { name: "Back" })).toBeNull();

    await act(async () => fireEvent.click(screen.getByRole("button", { name: "Show me around" })));
    expect(screen.getByRole("heading", { name: TOUR_STEPS[1]!.title })).toBeTruthy();
    await act(async () => fireEvent.click(screen.getByRole("button", { name: "Back" })));
    expect(screen.getByRole("heading", { name: TOUR_STEPS[0]!.title })).toBeTruthy();
  });

  it("ends on Add a job, which opens Add job on the board", async () => {
    renderTour();
    await screen.findByRole("dialog");
    await act(async () => fireEvent.click(screen.getByRole("button", { name: "Show me around" })));
    for (let i = 1; i < TOUR_STEPS.length - 1; i++) {
      await act(async () => fireEvent.click(screen.getByRole("button", { name: "Next" })));
    }
    expect(screen.getByRole("heading", { name: TOUR_STEPS.at(-1)!.title })).toBeTruthy();
    await act(async () => fireEvent.click(screen.getByRole("button", { name: "Add a job" })));
    expect(replace).toHaveBeenCalledWith("/board?add=1", { scroll: false });
  });

  it("Skip tour closes it and removes the parameter", async () => {
    search = "view=closed&tour=1";
    renderTour();
    await screen.findByRole("dialog");
    await act(async () => fireEvent.click(screen.getByRole("button", { name: "Skip tour" })));
    expect(replace).toHaveBeenCalledWith("/board?view=closed", { scroll: false });
  });
});
