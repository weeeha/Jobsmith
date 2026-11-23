import { describe, expect, it } from "vitest";
import { createHostLimiter, isApiHost, type LimiterClock } from "@/lib/feed/limiter";
import type { GuardedFetch, GuardResult } from "@/lib/intake/fetch-guard";

const okResult = (url: string): GuardResult => ({
  ok: true,
  data: { url, status: 200, contentType: "json", body: "{}", redirects: 0, etag: null, lastModified: null, retryAfterSeconds: null },
});

// A virtual clock: sleeping moves time forward at once.
function fakeClock(): LimiterClock & { time: number } {
  const clock = {
    time: 0,
    now() {
      return clock.time;
    },
    async sleep(ms: number) {
      clock.time += ms;
    },
  };
  return clock;
}

describe("createHostLimiter", () => {
  it("spaces requests to an ATS API host by 500 ms", async () => {
    const clock = fakeClock();
    const starts: number[] = [];
    const inner: GuardedFetch = async (url) => {
      starts.push(clock.now());
      return okResult(url);
    };
    const fetch = createHostLimiter({ clock }).wrap(inner);
    await Promise.all(["a", "b", "c"].map((p) => fetch(`https://boards-api.greenhouse.io/${p}`, { accept: "json" })));
    expect(starts).toEqual([0, 500, 1000]);
  });

  it("spaces requests to any other host by 2 seconds", async () => {
    const clock = fakeClock();
    const starts: number[] = [];
    const fetch = createHostLimiter({ clock }).wrap(async (url) => {
      starts.push(clock.now());
      return okResult(url);
    });
    await Promise.all(["a", "b"].map((p) => fetch(`https://northwind.example/${p}`, { accept: "html" })));
    expect(starts).toEqual([0, 2000]);
  });

  it("does not delay a request to a different host", async () => {
    const clock = fakeClock();
    const starts: number[] = [];
    const fetch = createHostLimiter({ clock }).wrap(async (url) => {
      starts.push(clock.now());
      return okResult(url);
    });
    await Promise.all([fetch("https://one.example/", { accept: "html" }), fetch("https://two.example/", { accept: "html" })]);
    expect(starts).toEqual([0, 0]);
  });

  it("runs at most 1 request per host at a time", async () => {
    const clock = fakeClock();
    let running = 0;
    let peak = 0;
    const gates: (() => void)[] = [];
    const fetch = createHostLimiter({ clock }).wrap(async (url) => {
      running += 1;
      peak = Math.max(peak, running);
      await new Promise<void>((resolve) => gates.push(resolve));
      running -= 1;
      return okResult(url);
    });
    const all = Promise.all([1, 2, 3].map((n) => fetch(`https://api.lever.co/${n}`, { accept: "json" })));
    for (let i = 0; i < 3; i += 1) {
      await new Promise((resolve) => setTimeout(resolve, 5));
      gates.shift()?.();
    }
    await all;
    expect(peak).toBe(1);
  });

  it("runs at most 4 requests at a time across hosts", async () => {
    const clock = fakeClock();
    let running = 0;
    let peak = 0;
    const gates: (() => void)[] = [];
    const fetch = createHostLimiter({ clock }).wrap(async (url) => {
      running += 1;
      peak = Math.max(peak, running);
      await new Promise<void>((resolve) => gates.push(resolve));
      running -= 1;
      return okResult(url);
    });
    const all = Promise.all(Array.from({ length: 6 }, (_, n) => fetch(`https://host${n}.example/`, { accept: "html" })));
    await new Promise((resolve) => setTimeout(resolve, 10));
    expect(running).toBe(4);
    while (gates.length > 0 || running > 0) {
      gates.shift()?.();
      await new Promise((resolve) => setTimeout(resolve, 2));
    }
    await all;
    expect(peak).toBe(4);
  });

  it("a rate_limited answer skips that host for the rest of the pass", async () => {
    const clock = fakeClock();
    let innerCalls = 0;
    const fetch = createHostLimiter({ clock }).wrap(async (url) => {
      innerCalls += 1;
      return url.includes("limited") ? { ok: false, code: "rate_limited", message: "x", retryAfterSeconds: 60 } : okResult(url);
    });
    expect((await fetch("https://limited.example/a", { accept: "html" })).ok).toBe(false);
    const again = await fetch("https://limited.example/b", { accept: "html" });
    expect(again).toMatchObject({ ok: false, code: "rate_limited" });
    expect(innerCalls).toBe(1);
    expect((await fetch("https://fine.example/", { accept: "html" })).ok).toBe(true);
  });

  it("skipHost is explicit too", async () => {
    const limiter = createHostLimiter({ clock: fakeClock() });
    let innerCalls = 0;
    const fetch = limiter.wrap(async (url) => {
      innerCalls += 1;
      return okResult(url);
    });
    limiter.skipHost("Skipped.Example");
    expect(await fetch("https://skipped.example/", { accept: "html" })).toMatchObject({ ok: false, code: "rate_limited" });
    expect(innerCalls).toBe(0);
  });

  it("API hosts are the Greenhouse, Lever and Ashby API hosts, US and EU", () => {
    for (const host of ["boards-api.greenhouse.io", "boards-api.eu.greenhouse.io", "api.lever.co", "api.eu.lever.co", "jobs.ashbyhq.com"]) {
      expect(isApiHost(host)).toBe(true);
    }
    expect(isApiHost("northwind.example")).toBe(false);
    expect(isApiHost("boards.greenhouse.io")).toBe(false);
  });
});
