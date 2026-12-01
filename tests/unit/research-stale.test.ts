import { describe, expect, it } from "vitest";
import { STALE_DAYS, ageDays, ageText, isStale } from "@/lib/research/stale";

const DAY = 24 * 60 * 60 * 1000;
const NOW = new Date("2026-03-01T12:00:00Z");
const daysAgo = (n: number) => new Date(NOW.getTime() - n * DAY);

describe("research staleness", () => {
  it("ageDays uses the later of createdAt and editedAt; 41 days gives 41; isStale is false at 30 and true at 31", () => {
    expect(STALE_DAYS).toBe(30);
    expect(ageDays({ createdAt: daysAgo(41), editedAt: null }, NOW)).toBe(41);
    expect(ageDays({ createdAt: daysAgo(90), editedAt: daysAgo(41) }, NOW)).toBe(41);
    expect(ageDays({ createdAt: daysAgo(10), editedAt: daysAgo(50) }, NOW)).toBe(10);
    expect(ageDays({ createdAt: daysAgo(30.9), editedAt: null }, NOW)).toBe(30);
    expect(isStale({ createdAt: daysAgo(30), editedAt: null }, NOW)).toBe(false);
    expect(isStale({ createdAt: daysAgo(31), editedAt: null }, NOW)).toBe(true);
  });

  it("never goes below zero for a date in the future", () => {
    expect(ageDays({ createdAt: new Date(NOW.getTime() + DAY), editedAt: null }, NOW)).toBe(0);
  });

  it("ageText(41) is '41 days old'", () => {
    expect(ageText(41)).toBe("41 days old");
    expect(ageText(31)).toBe("31 days old");
    expect(ageText(1)).toBe("1 day old");
  });
});
