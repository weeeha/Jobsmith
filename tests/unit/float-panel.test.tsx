// @vitest-environment jsdom
import * as React from "react";
import { describe, expect, it, vi } from "vitest";
import { act, fireEvent, render, screen, within } from "@testing-library/react";

import { FloatPanel, FloatPanelBody, FloatPanelHeader, FloatPanelNav } from "@/components/float-panel";

function Panel(props: {
  open?: boolean;
  onOpenChange?: (open: boolean) => void;
  onBack?: () => void;
  closeLabel?: string;
  nav?: boolean;
  current?: string;
  onSelect?: (id: string) => void;
}) {
  return (
    <FloatPanel open={props.open ?? true} onOpenChange={props.onOpenChange ?? (() => {})} labelledBy="fp-title">
      <FloatPanelHeader
        backLabel="Back to the feed"
        onBack={props.onBack}
        label="Job 2 of 7"
        actions={<a href="https://example.com/job">Open original</a>}
        closeLabel={props.closeLabel}
      />
      <FloatPanelBody
        id="fp-body"
        label="Overview"
        nav={
          props.nav ? (
            <FloatPanelNav
              label="Company sections"
              controls="fp-body"
              current={props.current ?? "overview"}
              onSelect={props.onSelect ?? (() => {})}
              items={[
                { id: "overview", label: "Overview" },
                { id: "jobs", label: "Jobs", count: 3 },
                { id: "notes", label: "Notes", attention: true },
              ]}
            />
          ) : undefined
        }
      >
        <h2 id="fp-title">Lead Product Designer</h2>
        <button type="button">Add to board</button>
      </FloatPanelBody>
    </FloatPanel>
  );
}

describe("FloatPanel", () => {
  it("is a modal dialog named by its heading, with the header and body inside", () => {
    render(<Panel />);
    const dialog = screen.getByRole("dialog", { name: "Lead Product Designer" });
    expect(dialog.getAttribute("aria-modal")).toBe("true");
    expect(dialog.getAttribute("data-slot")).toBe("float-panel");
    expect(dialog.className).toContain("float-panel");
    expect(within(dialog).getByRole("button", { name: "Back to the feed" })).toBeTruthy();
    expect(within(dialog).getByText("Job 2 of 7")).toBeTruthy();
    expect(within(dialog).getByRole("link", { name: "Open original" })).toBeTruthy();
    expect(within(dialog).getByRole("region", { name: "Overview" }).id).toBe("fp-body");
  });

  it("renders nothing while closed", () => {
    render(<Panel open={false} />);
    expect(screen.queryByRole("dialog")).toBeNull();
  });

  it("back closes the panel when no onBack is given", () => {
    const onOpenChange = vi.fn();
    render(<Panel onOpenChange={onOpenChange} />);
    fireEvent.click(screen.getByRole("button", { name: "Back to the feed" }));
    expect(onOpenChange).toHaveBeenCalledWith(false);
  });

  it("back runs onBack instead of closing when given", () => {
    const onOpenChange = vi.fn();
    const onBack = vi.fn();
    render(<Panel onOpenChange={onOpenChange} onBack={onBack} />);
    fireEvent.click(screen.getByRole("button", { name: "Back to the feed" }));
    expect(onBack).toHaveBeenCalledTimes(1);
    expect(onOpenChange).not.toHaveBeenCalled();
  });

  it("shows a close button only when closeLabel is given, and it closes", () => {
    const { unmount } = render(<Panel />);
    expect(screen.queryByRole("button", { name: "Close the job" })).toBeNull();
    unmount();
    const onOpenChange = vi.fn();
    render(<Panel onOpenChange={onOpenChange} closeLabel="Close the job" />);
    fireEvent.click(screen.getByRole("button", { name: "Close the job" }));
    expect(onOpenChange).toHaveBeenCalledWith(false);
  });

  it("Escape closes the panel", async () => {
    const onOpenChange = vi.fn();
    render(<Panel onOpenChange={onOpenChange} />);
    const dialog = screen.getByRole("dialog");
    await act(async () => {
      fireEvent.keyDown(dialog, { key: "Escape" });
    });
    expect(onOpenChange).toHaveBeenCalledWith(false);
  });

  it("traps focus: tabbing past the last control lands on the first one again", async () => {
    render(<Panel nav />);
    const dialog = screen.getByRole("dialog");
    // Base UI keeps focus in with guard elements on both sides of the panel;
    // reaching the guard after it sends focus to the first control, a frame later.
    const guards = Array.from(document.querySelectorAll<HTMLElement>("[data-base-ui-focus-guard]"));
    const after = guards.find((g) => g.compareDocumentPosition(dialog) & Node.DOCUMENT_POSITION_PRECEDING);
    expect(after).toBeTruthy();
    await act(async () => {
      after!.focus();
      // unslop-waive MOT-7 · waits one frame once, the frame Base UI moves focus in · a test step, not a running loop
      await new Promise((resolve) => requestAnimationFrame(() => resolve(null)));
      await new Promise((resolve) => setTimeout(resolve, 0));
    });
    expect(dialog.contains(document.activeElement)).toBe(true);
    expect(document.activeElement?.getAttribute("aria-label")).toBe("Back to the feed");
  });

  it("is modal: the page behind is hidden from assistive tech while the panel is open", () => {
    const { container } = render(
      <>
        <button type="button">Behind the panel</button>
        <Panel />
      </>,
    );
    expect(container.getAttribute("aria-hidden")).toBe("true");
  });

  it("puts a scrim behind the panel", () => {
    render(<Panel />);
    expect(document.querySelector('[data-slot="float-panel-scrim"]')).not.toBeNull();
  });
});

describe("FloatPanelNav", () => {
  it("lists the sections, marks the current one, shows counts and the attention dot", () => {
    render(<Panel nav current="jobs" />);
    const nav = screen.getByRole("navigation", { name: "Company sections" });
    const buttons = within(nav).getAllByRole("button");
    expect(buttons.map((b) => b.textContent)).toEqual(["Overview", "Jobs3", "Notes"]);
    expect(buttons[1].getAttribute("aria-current")).toBe("true");
    expect(buttons[0].getAttribute("aria-current")).toBeNull();
    for (const b of buttons) expect(b.getAttribute("aria-controls")).toBe("fp-body");
    expect(within(buttons[2]).getByRole("img", { name: "Needs attention" })).toBeTruthy();
  });

  it("reports the section picked", () => {
    const onSelect = vi.fn();
    render(<Panel nav onSelect={onSelect} />);
    fireEvent.click(screen.getByRole("button", { name: "Jobs3" }));
    expect(onSelect).toHaveBeenCalledWith("jobs");
  });
});
