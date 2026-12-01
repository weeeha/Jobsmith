// @vitest-environment jsdom
import * as React from "react";
import { describe, expect, it, vi } from "vitest";
import { render, screen, waitFor } from "@testing-library/react";
import { AddJobButtonPortal, AddJobSlot, AddJobSlotProvider } from "@/components/board/add-job-slot";
import { useOpenAddFromLink } from "@/components/board/use-open-add";

function FakeBoard({ wanted, onOpen }: { wanted: boolean; onOpen: (v: boolean) => void }) {
  const ref = React.useRef<HTMLButtonElement>(null);
  useOpenAddFromLink(wanted, ref, onOpen);
  return (
    <section aria-label="board">
      <AddJobButtonPortal>
        <button ref={ref}>Add job</button>
      </AddJobButtonPortal>
    </section>
  );
}

describe("Add job header slot", () => {
  it("without a provider the button stays inside the board", () => {
    render(<FakeBoard wanted={false} onOpen={() => {}} />);
    expect(screen.getByRole("region", { name: "board" }).contains(screen.getByRole("button", { name: "Add job" }))).toBe(true);
  });

  it("with a provider the button renders into the header slot, not the board", async () => {
    render(
      <AddJobSlotProvider>
        <header aria-label="header">
          <AddJobSlot />
        </header>
        <FakeBoard wanted={false} onOpen={() => {}} />
      </AddJobSlotProvider>,
    );
    const button = await screen.findByRole("button", { name: "Add job" });
    expect(screen.getByRole("banner", { name: "header" }).contains(button)).toBe(true);
    expect(screen.getByRole("region", { name: "board" }).contains(button)).toBe(false);
  });

  it("/board?add=1 still opens once the portaled button exists", async () => {
    // jsdom has no layout, so getClientRects is empty; stand in for a button on screen.
    const rects = vi.spyOn(HTMLElement.prototype, "getClientRects").mockReturnValue([{}] as unknown as DOMRectList);
    const onOpen = vi.fn();
    render(
      <AddJobSlotProvider>
        <AddJobSlot />
        <FakeBoard wanted onOpen={onOpen} />
      </AddJobSlotProvider>,
    );
    await waitFor(() => expect(onOpen).toHaveBeenCalledWith(true));
    expect(onOpen).toHaveBeenCalledTimes(1);
    rects.mockRestore();
  });
});
