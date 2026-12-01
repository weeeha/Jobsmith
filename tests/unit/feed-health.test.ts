import { describe, expect, it } from "vitest";
import { nextHealth, nextScanAt } from "@/lib/feed/health";

describe("nextHealth", () => {
  it("one failure warns, a second warns, a third is failing, one success is ok", () => {
    expect(nextHealth({ health: "ok", consecutiveFailures: 0 }, "failure")).toEqual({ health: "warning", consecutiveFailures: 1 });
    expect(nextHealth({ health: "warning", consecutiveFailures: 1 }, "failure")).toEqual({ health: "warning", consecutiveFailures: 2 });
    expect(nextHealth({ health: "warning", consecutiveFailures: 2 }, "failure")).toEqual({ health: "failing", consecutiveFailures: 3 });
    expect(nextHealth({ health: "failing", consecutiveFailures: 5 }, "failure")).toEqual({ health: "failing", consecutiveFailures: 6 });
    expect(nextHealth({ health: "failing", consecutiveFailures: 5 }, "success")).toEqual({ health: "ok", consecutiveFailures: 0 });
  });

  it("unsupported keeps the count and sets unsupported; skipped changes nothing", () => {
    expect(nextHealth({ health: "warning", consecutiveFailures: 2 }, "unsupported")).toEqual({ health: "unsupported", consecutiveFailures: 2 });
    expect(nextHealth({ health: "warning", consecutiveFailures: 2 }, "skipped")).toEqual({ health: "warning", consecutiveFailures: 2 });
    expect(nextHealth({ health: "ok", consecutiveFailures: 0 }, "skipped")).toEqual({ health: "ok", consecutiveFailures: 0 });
  });
});

describe("nextScanAt", () => {
  const now = new Date("2026-12-01T00:00:00Z");
  const hours = (d: Date) => (d.getTime() - now.getTime()) / 3_600_000;
  const at = (over: Partial<Parameters<typeof nextScanAt>[0]>) =>
    nextScanAt({ now, intervalHours: 6, consecutiveFailures: 0, rand: () => 0, ...over });

  it("is exactly one interval with no jitter and 10% more at the top of the jitter", () => {
    expect(hours(at({}))).toBe(6);
    expect(hours(at({ rand: () => 1 }))).toBeCloseTo(6.6, 10);
  });

  it("failures 1 and 2 keep one interval; 3, 4 and 5 double each time; 6 is capped at 48 hours", () => {
    expect([1, 2, 3, 4, 5, 6, 9].map((n) => hours(at({ consecutiveFailures: n })))).toEqual([6, 6, 12, 24, 48, 48, 48]);
  });

  it("the cap holds with the jitter too", () => {
    expect(hours(at({ consecutiveFailures: 6, rand: () => 1 }))).toBe(48);
  });

  it("takes the later of the interval and Retry-After", () => {
    expect(hours(at({ intervalHours: 3, retryAfterSeconds: 7200 }))).toBe(3);
    expect(hours(at({ intervalHours: 3, retryAfterSeconds: 86_400 }))).toBe(24);
  });
});
