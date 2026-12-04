// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { act, cleanup, fireEvent, render, screen } from "@testing-library/react";
import { RecordBar, type TakePlayer } from "@/components/speak/record-bar";
import type { MediaEnv, RecorderLike, StreamLike } from "@/components/player/record-answer";

class StubRecorder implements RecorderLike {
  mimeType = "audio/webm";
  ondataavailable: RecorderLike["ondataavailable"] = null;
  onstop: RecorderLike["onstop"] = null;
  start() {}
  stop() {
    this.ondataavailable?.({ data: new Blob([new Uint8Array([1, 2, 3])], { type: this.mimeType }) });
    this.onstop?.();
  }
}

function makeEnv(reject = false) {
  const trackStop = vi.fn();
  const env: MediaEnv = {
    getUserMedia: vi.fn(async () => {
      if (reject) throw new DOMException("denied", "NotAllowedError");
      return { getTracks: () => [{ stop: trackStop }] };
    }),
    createRecorder: () => new StubRecorder(),
  };
  return { env, trackStop };
}

function stubPlayer() {
  const player: TakePlayer & { played: number } = {
    played: 0,
    onended: null,
    play() {
      player.played += 1;
    },
    pause() {},
  };
  return player;
}

const fetchSpy = vi.fn();
const revoke = vi.fn();

beforeEach(() => {
  vi.stubGlobal("fetch", fetchSpy);
  URL.createObjectURL = vi.fn(() => "blob:take");
  URL.revokeObjectURL = revoke;
});
afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
  fetchSpy.mockReset();
  revoke.mockReset();
});

async function click(name: string | RegExp) {
  await act(async () => {
    fireEvent.click(screen.getByRole("button", { name }));
  });
}

describe("RecordBar", () => {
  it("a second Record click while the microphone prompt is open opens no second stream", async () => {
    let grant: (stream: StreamLike) => void = () => {};
    const trackStop = vi.fn();
    const env: MediaEnv = {
      getUserMedia: vi.fn(() => new Promise<StreamLike>((resolve) => (grant = resolve))),
      createRecorder: () => new StubRecorder(),
    };
    render(<RecordBar itemKey="word:0123456789abcdef" env={env} createPlayer={stubPlayer} />);
    await click("Record");
    await click("Record");
    expect(env.getUserMedia).toHaveBeenCalledTimes(1);
    await act(async () => grant({ getTracks: () => [{ stop: trackStop }] }));
    expect(screen.getByRole("status").textContent).toBe("Recording");
  });

  it("goes idle, recording, ready, playing and never fetches", async () => {
    const { env, trackStop } = makeEnv();
    const player = stubPlayer();
    render(<RecordBar itemKey="word:0123456789abcdef" env={env} createPlayer={() => player} />);
    expect(screen.getByRole("status").textContent).toBe("No take yet");
    expect(screen.getByText("0:00")).toBeTruthy();
    expect(screen.getByText("Takes stay in this browser and are gone when you leave the page.")).toBeTruthy();
    await click("Record");
    expect(screen.getByRole("status").textContent).toBe("Recording");
    await click("Stop");
    expect(trackStop).toHaveBeenCalled();
    expect(screen.getByRole("status").textContent).toBe("Take ready");
    expect(screen.getByRole("button", { name: "Record again" })).toBeTruthy();
    await click("Play");
    expect(player.played).toBe(1);
    expect(screen.getByRole("status").textContent).toBe("Playing");
    await act(async () => player.onended?.());
    expect(screen.getByRole("status").textContent).toBe("Take ready");
    expect(fetchSpy).not.toHaveBeenCalled();
  });

  it("shows Microphone blocked when getUserMedia rejects", async () => {
    const { env } = makeEnv(true);
    render(<RecordBar itemKey="word:0123456789abcdef" env={env} createPlayer={stubPlayer} />);
    await click("Record");
    expect(screen.getByRole("status").textContent).toBe("Microphone blocked");
  });

  it("drops the take when the item key changes", async () => {
    const { env } = makeEnv();
    const { rerender } = render(<RecordBar itemKey="word:0123456789abcdef" env={env} createPlayer={stubPlayer} />);
    await click("Record");
    await click("Stop");
    expect(screen.getByRole("status").textContent).toBe("Take ready");
    rerender(<RecordBar itemKey="word:fedcba9876543210" env={env} createPlayer={stubPlayer} />);
    expect(screen.getByRole("status").textContent).toBe("No take yet");
    expect(revoke).toHaveBeenCalledWith("blob:take");
    expect((screen.getByRole("button", { name: "Play" }) as HTMLButtonElement).disabled).toBe(true);
  });

  it("stops a microphone stream that arrives after the bar has gone", async () => {
    const trackStop = vi.fn();
    let grant: (stream: StreamLike) => void = () => {};
    const env: MediaEnv = {
      getUserMedia: vi.fn(() => new Promise<StreamLike>((resolve) => (grant = resolve))),
      createRecorder: () => new StubRecorder(),
    };
    const view = render(<RecordBar itemKey="word:0123456789abcdef" env={env} createPlayer={() => stubPlayer()} />);
    await click("Record");
    view.unmount();
    await act(async () => grant({ getTracks: () => [{ stop: trackStop }] }));
    expect(trackStop).toHaveBeenCalledTimes(1);
  });

  it("stops a stream that arrives after moving to another item", async () => {
    const trackStop = vi.fn();
    let grant: (stream: StreamLike) => void = () => {};
    const env: MediaEnv = {
      getUserMedia: vi.fn(() => new Promise<StreamLike>((resolve) => (grant = resolve))),
      createRecorder: () => new StubRecorder(),
    };
    const view = render(<RecordBar itemKey="word:0123456789abcdef" env={env} createPlayer={() => stubPlayer()} />);
    await click("Record");
    view.rerender(<RecordBar itemKey="word:fedcba9876543210" env={env} createPlayer={() => stubPlayer()} />);
    await act(async () => grant({ getTracks: () => [{ stop: trackStop }] }));
    expect(trackStop).toHaveBeenCalledTimes(1);
    expect(screen.getByRole("status").textContent).toBe("No take yet");
  });
});
