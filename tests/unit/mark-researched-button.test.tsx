// @vitest-environment jsdom
import { describe, expect, it, vi } from "vitest";
import { act, fireEvent, render, screen } from "@testing-library/react";
import { LiveAnnouncerProvider } from "@/components/live-announcer";
import { MarkResearchedButton } from "@/components/job/mark-researched-button";

vi.mock("@/app/(app)/jobs/[slug]/actions", () => ({ markResearchedAction: vi.fn() }));
vi.mock("sonner", () => ({ toast: { error: vi.fn(), success: vi.fn() } }));

describe("MarkResearchedButton", () => {
  it("calls the action once with the job id, announces and reports done", async () => {
    const act1 = vi.fn(async () => ({ ok: true as const, data: null }));
    const onDone = vi.fn();
    render(
      <LiveAnnouncerProvider>
        <MarkResearchedButton opportunityId="job-1" act={act1} onDone={onDone} />
      </LiveAnnouncerProvider>,
    );
    await act(async () => {
      fireEvent.click(screen.getByRole("button", { name: "Mark as researched" }));
      await Promise.resolve();
    });
    expect(act1).toHaveBeenCalledTimes(1);
    expect(act1).toHaveBeenCalledWith("job-1");
    expect(onDone).toHaveBeenCalledTimes(1);
    await act(async () => {
      await new Promise((resolve) => setTimeout(resolve, 80));
    });
    expect(screen.getByRole("status").textContent).toBe("Marked as researched.");
  });
});
