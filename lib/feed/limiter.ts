import type { GuardedFetch, GuardResult } from "@/lib/intake/fetch-guard";
import { TIMING } from "./values";

export type LimiterClock = { now(): number; sleep(ms: number): Promise<void> };

const realClock: LimiterClock = {
  now: () => Date.now(),
  sleep: (ms) => new Promise((resolve) => setTimeout(resolve, ms)),
};

// ATS API hosts, US and EU: 500 ms apart. Every other host: 2 seconds apart.
const API_HOSTS = new Set([
  "boards-api.greenhouse.io",
  "boards-api.eu.greenhouse.io",
  "api.lever.co",
  "api.eu.lever.co",
  "jobs.ashbyhq.com",
]);
export const isApiHost = (host: string): boolean => API_HOSTS.has(host.toLowerCase());

class Semaphore {
  private waiting: (() => void)[] = [];
  private free: number;
  constructor(size: number) {
    this.free = size;
  }
  async acquire(): Promise<void> {
    if (this.free > 0) {
      this.free -= 1;
      return;
    }
    await new Promise<void>((resolve) => this.waiting.push(resolve));
  }
  release(): void {
    const next = this.waiting.shift();
    if (next) next();
    else this.free += 1;
  }
}

type HostState = { tail: Promise<void>; lastStart: number | null };

// Within a pass: at most 4 requests in flight, at most 1 per host, a gap between requests to
// one host measured from the previous request's start, and a host that answered rate_limited is
// skipped for the rest of the pass. It reads time only through its clock.
export function createHostLimiter(opts: { clock?: LimiterClock } = {}) {
  const clock = opts.clock ?? realClock;
  const global = new Semaphore(TIMING.inFlightMax);
  const hosts = new Map<string, HostState>();
  const skipped = new Set<string>();

  const limited: GuardResult = { ok: false, code: "rate_limited", message: "rate_limited" };

  return {
    skipHost(host: string): void {
      skipped.add(host.toLowerCase());
    },
    wrap(fetch: GuardedFetch): GuardedFetch {
      return async (url, options) => {
        if (!URL.canParse(url)) return fetch(url, options);
        const host = new URL(url).hostname.toLowerCase();
        if (skipped.has(host)) return limited;

        let state = hosts.get(host);
        if (!state) {
          state = { tail: Promise.resolve(), lastStart: null };
          hosts.set(host, state);
        }
        // One request at a time per host: queue behind the one before.
        const previous = state.tail;
        let release!: () => void;
        state.tail = new Promise<void>((resolve) => {
          release = resolve;
        });
        await previous;
        try {
          if (skipped.has(host)) return limited;
          const gap = isApiHost(host) ? TIMING.hostGapApiMs : TIMING.hostGapOtherMs;
          if (state.lastStart !== null) {
            const wait = state.lastStart + gap - clock.now();
            if (wait > 0) await clock.sleep(wait);
          }
          await global.acquire();
          try {
            state.lastStart = clock.now();
            const result = await fetch(url, options);
            if (!result.ok && result.code === "rate_limited") skipped.add(host);
            return result;
          } finally {
            global.release();
          }
        } finally {
          release();
        }
      };
    },
  };
}
