import { describe, expect, it } from "vitest";
import { feedDeps, feedFetch } from "@/lib/feed/deps";
import { guardedFetch } from "@/lib/intake/fetch-guard";
import type { FeedConfig } from "@/lib/feed/config";

const base: FeedConfig = { scanOff: false, fetchMode: "network", fixturesPath: null, maxCompanies: 100, scoresPerDayMax: 100, jsearchKey: null };

describe("feedFetch", () => {
  it("is the guard by default and the fixture fetch when FEED_FETCH=fixtures", async () => {
    expect(feedFetch(base)).toBe(guardedFetch);
    const fixtures = feedFetch({ ...base, fetchMode: "fixtures", fixturesPath: "tests/fixtures/feed/manifest.json" });
    expect(fixtures).not.toBe(guardedFetch);
    const result = await fixtures("https://boards-api.greenhouse.io/v1/boards/northwind/jobs", { accept: "json" });
    expect(result.ok).toBe(true);
  });
});

describe("feedDeps", () => {
  it("wires the clock and the random source", () => {
    const deps = feedDeps(base);
    expect(deps.fetch).toBe(guardedFetch);
    expect(Math.abs(deps.now().getTime() - Date.now())).toBeLessThan(1000);
    const r = deps.rand();
    expect(r >= 0 && r < 1).toBe(true);
  });
});
