// @vitest-environment jsdom
import { act } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { cleanup, render, screen } from "@testing-library/react";
import { ReturnPoller } from "@/components/billing/return-poller";
import type { PlanReading } from "@/lib/billing/action-result";

beforeEach(() => vi.useFakeTimers());
afterEach(() => {
  cleanup();
  vi.useRealTimers();
});

describe("ReturnPoller", () => {
  it("shows Confirming while the plan is unchanged and polls every 3000 ms", async () => {
    const read = vi.fn(async (): Promise<PlanReading> => ({ plan: "trial", status: "trialing" }));
    render(<ReturnPoller initial={{ plan: "trial", status: "trialing" }} readPlan={read} />);
    expect(screen.getByRole("status").textContent).toBe("Confirming with Stripe");
    await act(async () => {
      await vi.advanceTimersByTimeAsync(2999);
    });
    expect(read).not.toHaveBeenCalled();
    await act(async () => {
      await vi.advanceTimersByTimeAsync(1);
    });
    expect(read).toHaveBeenCalledTimes(1);
    await act(async () => {
      await vi.advanceTimersByTimeAsync(3000);
    });
    expect(read).toHaveBeenCalledTimes(2);
  });

  it("stops after 60 seconds with the will-update sentence", async () => {
    const read = vi.fn(async (): Promise<PlanReading> => ({ plan: "trial", status: "trialing" }));
    render(<ReturnPoller initial={{ plan: "trial", status: "trialing" }} readPlan={read} />);
    await act(async () => {
      await vi.advanceTimersByTimeAsync(63_000);
    });
    expect(screen.getByRole("status").textContent).toBe("Your plan will update as soon as Stripe confirms.");
    const calls = read.mock.calls.length;
    await act(async () => {
      await vi.advanceTimersByTimeAsync(30_000);
    });
    expect(read.mock.calls.length).toBe(calls);
  });

  it("shows the new plan once the row changes and stops polling", async () => {
    let reading: PlanReading = { plan: "trial", status: "trialing" };
    const read = vi.fn(async () => reading);
    render(<ReturnPoller initial={reading} readPlan={read} />);
    reading = { plan: "standard", status: "active" };
    await act(async () => {
      await vi.advanceTimersByTimeAsync(3000);
    });
    expect(screen.getByRole("status").textContent).toBe("Your plan is Standard.");
    const calls = read.mock.calls.length;
    await act(async () => {
      await vi.advanceTimersByTimeAsync(12_000);
    });
    expect(read.mock.calls.length).toBe(calls);
  });

  it("shows the plan at once when the webhook beat the page", () => {
    render(<ReturnPoller initial={{ plan: "plus", status: "active" }} readPlan={async () => ({ plan: "plus", status: "active" })} />);
    expect(screen.getByRole("status").textContent).toBe("Your plan is Plus.");
  });
});
