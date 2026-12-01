import { TIMING, type FeedHealth } from "./values";

export type HealthState = { health: FeedHealth; consecutiveFailures: number };
export type HealthOutcome = "success" | "failure" | "unsupported" | "skipped";

// One failed scan is a warning, three in a row is failing, one success is ok again.
// A partial listing counts as a success (decision D4). An unsupported source keeps
// its failure count; a skipped scan (robots unreachable, over a budget) changes nothing.
export function nextHealth(prev: HealthState, outcome: HealthOutcome): HealthState {
  switch (outcome) {
    case "success":
      return { health: "ok", consecutiveFailures: 0 };
    case "failure": {
      const consecutiveFailures = prev.consecutiveFailures + 1;
      return { health: consecutiveFailures >= 3 ? "failing" : "warning", consecutiveFailures };
    }
    case "unsupported":
      return { health: "unsupported", consecutiveFailures: prev.consecutiveFailures };
    case "skipped":
      return { ...prev };
  }
}

export type NextScanInput = {
  now: Date;
  intervalHours: number;
  consecutiveFailures: number;
  rand: () => number;
  retryAfterSeconds?: number;
};

const HOUR_MS = 3_600_000;

// interval x 2^(failures - 2) from the third failure on, at most 48 hours, plus up to
// 10% jitter; never before the time a Retry-After asked for.
export function nextScanAt(input: NextScanInput): Date {
  const { now, intervalHours, consecutiveFailures, rand, retryAfterSeconds } = input;
  const multiplier = consecutiveFailures >= 3 ? 2 ** (consecutiveFailures - 2) : 1;
  const intervalMs = Math.min(intervalHours * multiplier * (1 + rand() * TIMING.jitterMax) * HOUR_MS, TIMING.maxBackoffHours * HOUR_MS);
  const retryMs = retryAfterSeconds !== undefined ? retryAfterSeconds * 1000 : 0;
  return new Date(now.getTime() + Math.max(intervalMs, retryMs));
}

