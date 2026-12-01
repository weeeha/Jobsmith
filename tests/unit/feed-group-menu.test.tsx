// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { GroupMenu } from "@/components/feed/group-menu";

afterEach(cleanup);

function open(over: Partial<React.ComponentProps<typeof GroupMenu>> = {}) {
  const handlers = { onSnooze: vi.fn(), onMarkSeen: vi.fn(), onStop: vi.fn() };
  render(<GroupMenu label="Northwind" canSnooze canStop {...handlers} {...over} />);
  fireEvent.click(screen.getByRole("button", { name: "Actions for Northwind" }));
  return handlers;
}

describe("GroupMenu", () => {
  it("offers Snooze source for 1, 7 and 30 days, Mark group seen and Stop tracking", async () => {
    const h = open();
    for (const name of ["1 day", "7 days", "30 days", "Mark group seen", "Stop tracking"]) {
      expect(await screen.findByRole("menuitem", { name })).toBeTruthy();
    }
    expect(screen.getByText("Snooze source")).toBeTruthy();
    fireEvent.click(screen.getByRole("menuitem", { name: "7 days" }));
    expect(h.onSnooze).toHaveBeenCalledWith(7);
  });

  it("a source group has no Stop tracking", async () => {
    open({ canStop: false });
    expect(await screen.findByRole("menuitem", { name: "Mark group seen" })).toBeTruthy();
    expect(screen.queryByRole("menuitem", { name: "Stop tracking" })).toBeNull();
  });
});
