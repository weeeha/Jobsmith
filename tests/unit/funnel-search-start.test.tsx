// @vitest-environment jsdom
import { describe, expect, it, vi } from "vitest";
import { act, fireEvent, render, screen } from "@testing-library/react";
import { SearchStart } from "@/components/funnel/search-start";

describe("SearchStart", () => {
  it("shows the date, or the prompt when none is set", () => {
    const action = vi.fn();
    const { unmount } = render(<SearchStart value="2026-09-01" action={action} />);
    expect(screen.getByText("This search started on 1 Sep 2026")).not.toBeNull();
    expect(screen.getByRole("button", { name: "Edit" })).not.toBeNull();
    unmount();
    render(<SearchStart value={null} action={action} />);
    expect(screen.getByText("Set when this search started")).not.toBeNull();
  });

  it("saves through the action with the dialog's date", async () => {
    const action = vi.fn().mockResolvedValue({ ok: true });
    render(<SearchStart value="2026-09-01" action={action} />);
    await act(async () => {
      fireEvent.click(screen.getByRole("button", { name: "Edit" }));
    });
    const dialog = screen.getByRole("dialog");
    const input = screen.getByLabelText("Start date") as HTMLInputElement;
    expect(input.value).toBe("2026-09-01");
    await act(async () => {
      fireEvent.change(input, { target: { value: "2026-10-05" } });
    });
    await act(async () => {
      fireEvent.click(dialog.querySelector('button[type="submit"]')!);
      await Promise.resolve();
    });
    expect(action).toHaveBeenCalledTimes(1);
    const sent = action.mock.calls[0][1] as FormData;
    expect(sent.get("searchStartedOn")).toBe("2026-10-05");
  });

  it("shows the action's error in an alert", async () => {
    const action = vi.fn().mockResolvedValue({ ok: false, code: "invalid", message: "Enter a date that is not in the future." });
    render(<SearchStart value={null} action={action} />);
    await act(async () => {
      fireEvent.click(screen.getByRole("button", { name: "Set date" }));
    });
    await act(async () => {
      fireEvent.click(screen.getByRole("dialog").querySelector('button[type="submit"]')!);
      await Promise.resolve();
    });
    expect(screen.getByRole("alert").textContent).toBe("Enter a date that is not in the future.");
  });
});
