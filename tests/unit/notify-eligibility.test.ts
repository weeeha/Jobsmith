import { describe, expect, it } from "vitest";
import { eligibleForAlert, type AlertContext, type AlertFacts } from "@/lib/notify/rules";

const NOW = new Date("2026-12-01T12:00:00Z");
const hoursAgo = (h: number) => new Date(NOW.getTime() - h * 3_600_000);
const ctx: AlertContext = { now: NOW, threshold: 70, trackedWithoutScore: true };
const item = (over: Partial<AlertFacts> = {}): AlertFacts => ({
  state: "new",
  duplicateOfId: null,
  filterPass: true,
  sourceSnoozedUntil: null,
  sourceKind: "company",
  notifiedAt: null,
  firstSeenAt: hoursAgo(1),
  fitScore: 80,
  ...over,
});

describe("eligibleForAlert", () => {
  it("alerts for a new primary item that passes the filters, from an unsnoozed source, not yet notified, seen within 48 hours, at or above the threshold", () => {
    expect(eligibleForAlert(item(), ctx)).toBe(true);
    expect(eligibleForAlert(item({ fitScore: 70 }), ctx)).toBe(true);
  });

  it("does not alert below the threshold", () => {
    expect(eligibleForAlert(item({ fitScore: 69 }), ctx)).toBe(false);
  });

  it("the threshold is the one the caller passes (alerts.threshold, else the preference)", () => {
    expect(eligibleForAlert(item({ fitScore: 75 }), { ...ctx, threshold: 90 })).toBe(false);
    expect(eligibleForAlert(item({ fitScore: 75 }), { ...ctx, threshold: 60 })).toBe(true);
  });

  it("a tracked company item with no score alerts when trackedWithoutScore is on and not when it is off", () => {
    expect(eligibleForAlert(item({ fitScore: null }), ctx)).toBe(true);
    expect(eligibleForAlert(item({ fitScore: null }), { ...ctx, trackedWithoutScore: false })).toBe(false);
  });

  it("an unscored item from an RSS or preset source never alerts", () => {
    for (const sourceKind of ["rss", "remotive", "remoteok"]) {
      expect(eligibleForAlert(item({ fitScore: null, sourceKind }), ctx)).toBe(false);
    }
    // A scored RSS item above the threshold does.
    expect(eligibleForAlert(item({ sourceKind: "rss", fitScore: 90 }), ctx)).toBe(true);
  });

  it("does not alert at 49 hours and alerts at 47", () => {
    expect(eligibleForAlert(item({ firstSeenAt: hoursAgo(49) }), ctx)).toBe(false);
    expect(eligibleForAlert(item({ firstSeenAt: hoursAgo(48) }), ctx)).toBe(false);
    expect(eligibleForAlert(item({ firstSeenAt: hoursAgo(47) }), ctx)).toBe(true);
  });

  it("does not alert for seen, saved, dismissed or expired items, duplicates, filter misses, snoozed sources or notified items", () => {
    for (const state of ["seen", "saved", "dismissed", "expired"]) expect(eligibleForAlert(item({ state }), ctx)).toBe(false);
    expect(eligibleForAlert(item({ duplicateOfId: "x" }), ctx)).toBe(false);
    expect(eligibleForAlert(item({ filterPass: false }), ctx)).toBe(false);
    expect(eligibleForAlert(item({ sourceSnoozedUntil: new Date(NOW.getTime() + 1000) }), ctx)).toBe(false);
    expect(eligibleForAlert(item({ sourceSnoozedUntil: new Date(NOW.getTime() - 1000) }), ctx)).toBe(true);
    expect(eligibleForAlert(item({ notifiedAt: hoursAgo(2) }), ctx)).toBe(false);
  });
});
