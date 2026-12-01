import { describe, expect, it } from "vitest";
import { DEFAULT_FEED_SETTINGS, effectiveScoreCap, parseFeedSettings } from "@/lib/feed/settings";

describe("parseFeedSettings", () => {
  it("reads an empty document as the defaults", () => {
    expect(parseFeedSettings({})).toEqual(DEFAULT_FEED_SETTINGS);
    expect(parseFeedSettings(null)).toEqual(DEFAULT_FEED_SETTINGS);
    expect(parseFeedSettings("junk")).toEqual(DEFAULT_FEED_SETTINGS);
    expect(DEFAULT_FEED_SETTINGS).toMatchObject({
      version: 1,
      scoresPerDay: 30,
      alerts: {
        threshold: null,
        trackedWithoutScore: true,
        telegramMode: "digest",
        emailMode: "off",
        digestHours: [9, 17],
        quietHours: { start: 21, end: 8 },
      },
    });
  });

  it("each field falls back on its own", () => {
    const parsed = parseFeedSettings({
      scoresPerDay: "many",
      alerts: { threshold: 80, telegramMode: "loud", emailMode: "digest", digestHours: [7, 7, 30], quietHours: { start: 1 } },
    });
    expect(parsed.scoresPerDay).toBe(30);
    expect(parsed.alerts).toMatchObject({
      threshold: 80,
      telegramMode: "digest",
      emailMode: "digest",
      digestHours: [9, 17],
      quietHours: { start: 21, end: 8 },
    });
  });

  it("keeps good values, sorts and dedupes digest hours, and accepts null quiet hours", () => {
    const parsed = parseFeedSettings({ scoresPerDay: 5, alerts: { digestHours: [18, 8, 8], quietHours: null, trackedWithoutScore: false } });
    expect(parsed.scoresPerDay).toBe(5);
    expect(parsed.alerts.digestHours).toEqual([8, 18]);
    expect(parsed.alerts.quietHours).toBeNull();
    expect(parsed.alerts.trackedWithoutScore).toBe(false);
  });
});

describe("effectiveScoreCap", () => {
  it("is bounded to the instance ceiling and never negative", () => {
    expect(effectiveScoreCap({ scoresPerDay: 80 }, 50)).toBe(50);
    expect(effectiveScoreCap({ scoresPerDay: 20 }, 50)).toBe(20);
    expect(effectiveScoreCap({ scoresPerDay: 20 }, 0)).toBe(0);
    expect(effectiveScoreCap({ scoresPerDay: -3 }, 50)).toBe(0);
  });
});
