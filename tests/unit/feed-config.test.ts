import { describe, expect, it } from "vitest";
import { parseFeedConfig } from "@/lib/feed/config";

describe("parseFeedConfig", () => {
  it("defaults", () => {
    expect(parseFeedConfig({})).toEqual({
      ok: true,
      config: { scanOff: false, fetchMode: "network", fixturesPath: null, maxCompanies: 100, scoresPerDayMax: 100, jsearchKey: null },
    });
  });
  it("FEED_SCAN=off turns scanning off and a stray value is invalid", () => {
    const off = parseFeedConfig({ FEED_SCAN: "off" });
    expect(off.ok && off.config.scanOff).toBe(true);
    expect(parseFeedConfig({ FEED_SCAN: "sometimes" })).toEqual({ ok: false, invalid: ["FEED_SCAN"] });
  });
  it("FEED_FETCH=fixtures needs FEED_FIXTURES", () => {
    expect(parseFeedConfig({ FEED_FETCH: "fixtures" })).toEqual({ ok: false, invalid: ["FEED_FIXTURES"] });
    const ok = parseFeedConfig({ FEED_FETCH: "fixtures", FEED_FIXTURES: "tests/fixtures/feed/manifest.json" });
    expect(ok.ok && ok.config.fixturesPath).toBe("tests/fixtures/feed/manifest.json");
    expect(parseFeedConfig({ FEED_FETCH: "live" })).toEqual({ ok: false, invalid: ["FEED_FETCH"] });
  });
  it("reads the two numbers", () => {
    expect(parseFeedConfig({ FEED_MAX_COMPANIES: "abc" })).toEqual({ ok: false, invalid: ["FEED_MAX_COMPANIES"] });
    expect(parseFeedConfig({ FEED_MAX_COMPANIES: "0" })).toEqual({ ok: false, invalid: ["FEED_MAX_COMPANIES"] });
    const zero = parseFeedConfig({ FEED_SCORES_PER_DAY_MAX: "0" });
    expect(zero.ok && zero.config.scoresPerDayMax).toBe(0);
    expect(parseFeedConfig({ FEED_SCORES_PER_DAY_MAX: "-1" })).toEqual({ ok: false, invalid: ["FEED_SCORES_PER_DAY_MAX"] });
  });
  it("lists every bad name at once", () => {
    const result = parseFeedConfig({ FEED_SCAN: "x", FEED_MAX_COMPANIES: "y" });
    expect(result).toEqual({ ok: false, invalid: ["FEED_SCAN", "FEED_MAX_COMPANIES"] });
  });
});
