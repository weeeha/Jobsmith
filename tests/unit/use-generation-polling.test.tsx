// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { act, render, screen } from "@testing-library/react";
import { LiveAnnouncerProvider } from "@/components/live-announcer";
import { useGenerationPolling } from "@/components/generate/use-generation-polling";
import type { GenerationView } from "@/lib/generate/status";

const refresh = vi.fn();
vi.mock("next/navigation", () => ({ useRouter: () => ({ refresh, push: vi.fn(), replace: vi.fn() }) }));
vi.mock("@/app/(app)/jobs/[slug]/generate-actions", () => ({ listGenerationsAction: vi.fn() }));

const view = (status: GenerationView["status"]): GenerationView => ({
  id: "g1", task: "tailored_cv", status, startedAt: new Date(), finishedAt: null, errorCode: null, message: null,
  warnings: [], artifactKey: null, version: null, fromNote: null, stageId: null, credits: 0,
});

function Probe({ list, initial, active = false }: { list: (id: string) => Promise<GenerationView[]>; initial: GenerationView[]; active?: boolean }) {
  const views = useGenerationPolling("op", active, initial, list);
  return <p data-testid="s">{views.map((v) => v.status).join(",")}</p>;
}

beforeEach(() => {
  vi.useFakeTimers();
  refresh.mockReset();
});
afterEach(() => vi.useRealTimers());

describe("useGenerationPolling", () => {
  it("polls every 3000 ms while a run is going, stops when it is done, and announces once", async () => {
    const list = vi.fn()
      .mockResolvedValueOnce([view("running")])
      .mockResolvedValueOnce([view("done")])
      .mockResolvedValue([view("done")]);
    render(
      <LiveAnnouncerProvider>
        <Probe list={list} initial={[view("running")]} />
      </LiveAnnouncerProvider>,
    );
    expect(list).not.toHaveBeenCalled();
    await act(async () => { await vi.advanceTimersByTimeAsync(2999); });
    expect(list).not.toHaveBeenCalled();
    await act(async () => { await vi.advanceTimersByTimeAsync(1); });
    expect(list).toHaveBeenCalledTimes(1);
    await act(async () => { await vi.advanceTimersByTimeAsync(3000); });
    expect(list).toHaveBeenCalledTimes(2);
    expect(screen.getByTestId("s").textContent).toBe("done");
    expect(refresh).toHaveBeenCalledTimes(1);
    await act(async () => { await vi.advanceTimersByTimeAsync(60_000); });
    expect(list).toHaveBeenCalledTimes(2);
    await act(async () => { await vi.advanceTimersByTimeAsync(100); });
    expect(screen.getByRole("status").textContent).toBe("Your CV is ready");
  });

  it("stops after 110 polls", async () => {
    const list = vi.fn().mockResolvedValue([view("running")]);
    render(
      <LiveAnnouncerProvider>
        <Probe list={list} initial={[view("running")]} />
      </LiveAnnouncerProvider>,
    );
    await act(async () => { await vi.advanceTimersByTimeAsync(3000 * 130); });
    expect(list).toHaveBeenCalledTimes(110);
  });

  it("does nothing when no run is going and none was started", async () => {
    const list = vi.fn().mockResolvedValue([]);
    render(
      <LiveAnnouncerProvider>
        <Probe list={list} initial={[view("done")]} />
      </LiveAnnouncerProvider>,
    );
    await act(async () => { await vi.advanceTimersByTimeAsync(20_000); });
    expect(list).not.toHaveBeenCalled();
  });
});
