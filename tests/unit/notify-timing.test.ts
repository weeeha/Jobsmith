import { describe, expect, it } from "vitest";
import { asFoundAllowance, inQuietHours, nextDigestAt } from "@/lib/notify/rules";

const iso = (d: Date | null) => d?.toISOString() ?? null;
const base = { digestHours: [9, 17], quietHours: null, timeZone: "UTC" };

describe("nextDigestAt", () => {
  it("picks the next slot today, then tomorrow's first, and is strictly after now", () => {
    expect(iso(nextDigestAt({ ...base, now: new Date("2026-11-21T10:00:00Z") }))).toBe("2026-11-21T17:00:00.000Z");
    expect(iso(nextDigestAt({ ...base, now: new Date("2026-11-21T18:00:00Z") }))).toBe("2026-11-22T09:00:00.000Z");
    expect(iso(nextDigestAt({ ...base, now: new Date("2026-11-21T09:00:00Z") }))).toBe("2026-11-21T17:00:00.000Z");
  });

  it("is null with no digest hours", () => {
    expect(nextDigestAt({ ...base, digestHours: [], now: new Date("2026-11-21T10:00:00Z") })).toBeNull();
  });

  it("holds across the spring forward change in Toronto", () => {
    const next = nextDigestAt({ digestHours: [9], quietHours: null, timeZone: "America/Toronto", now: new Date("2026-03-08T04:00:00Z") });
    expect(iso(next)).toBe("2026-03-08T13:00:00.000Z");
  });

  it("holds across the fall back change in Toronto", () => {
    const next = nextDigestAt({ digestHours: [9], quietHours: null, timeZone: "America/Toronto", now: new Date("2026-11-01T04:00:00Z") });
    expect(iso(next)).toBe("2026-11-01T14:00:00.000Z");
  });

  it("a digest hour that does not exist on a spring-forward day never lands at or before now and within 26 hours", () => {
    const now = new Date("2026-03-08T04:00:00Z");
    const next = nextDigestAt({ digestHours: [2], quietHours: null, timeZone: "America/Toronto", now })!;
    expect(next.getTime()).toBeGreaterThan(now.getTime());
    expect(next.getTime() - now.getTime()).toBeLessThanOrEqual(26 * 3_600_000);
  });

  it("a slot inside quiet hours moves to the quiet end", () => {
    const quiet = { start: 21, end: 8 };
    expect(iso(nextDigestAt({ digestHours: [9, 21], quietHours: quiet, timeZone: "UTC", now: new Date("2026-11-21T10:00:00Z") }))).toBe("2026-11-22T08:00:00.000Z");
    expect(iso(nextDigestAt({ digestHours: [22], quietHours: quiet, timeZone: "UTC", now: new Date("2026-11-21T10:00:00Z") }))).toBe("2026-11-22T08:00:00.000Z");
    expect(iso(nextDigestAt({ digestHours: [3], quietHours: quiet, timeZone: "UTC", now: new Date("2026-11-21T10:00:00Z") }))).toBe("2026-11-22T08:00:00.000Z");
  });

  it("works in a zone with quiet hours expressed in local time", () => {
    const next = nextDigestAt({ digestHours: [22], quietHours: { start: 21, end: 8 }, timeZone: "America/Toronto", now: new Date("2026-11-21T15:00:00Z") });
    // 22:00 Toronto (EST) is quiet; the quiet end is 08:00 EST the next morning = 13:00Z.
    expect(iso(next)).toBe("2026-11-22T13:00:00.000Z");
  });
});

describe("inQuietHours", () => {
  it("spans midnight as written: start inclusive, end exclusive", () => {
    const quiet = { start: 21, end: 8 };
    expect([22, 3, 21].map((h) => inQuietHours(h, quiet))).toEqual([true, true, true]);
    expect([8, 20, 12].map((h) => inQuietHours(h, quiet))).toEqual([false, false, false]);
  });
  it("handles a window that does not span midnight, null and equal start and end", () => {
    expect(inQuietHours(9, { start: 8, end: 21 })).toBe(true);
    expect(inQuietHours(21, { start: 8, end: 21 })).toBe(false);
    expect(inQuietHours(3, null)).toBe(false);
    expect(inQuietHours(3, { start: 5, end: 5 })).toBe(false);
  });
});

describe("asFoundAllowance", () => {
  const zone = "America/Toronto";
  it("allows 6 per local day and refuses the 7th until the next local day", () => {
    const now = new Date("2026-12-01T15:00:00Z");
    expect(asFoundAllowance({ sentDay: "2026-12-01", sentToday: 5 }, now, zone, 6)).toEqual({ allowed: true, sentToday: 5 });
    expect(asFoundAllowance({ sentDay: "2026-12-01", sentToday: 6 }, now, zone, 6)).toEqual({ allowed: false, sentToday: 6 });
  });
  it("sent_today resets when the local date changes in the profile zone", () => {
    // 03:00Z on 2 December is still 1 December in Toronto, and 05:30Z is 2 December.
    expect(asFoundAllowance({ sentDay: "2026-12-01", sentToday: 6 }, new Date("2026-12-02T03:00:00Z"), zone, 6).allowed).toBe(false);
    expect(asFoundAllowance({ sentDay: "2026-12-01", sentToday: 6 }, new Date("2026-12-02T05:30:00Z"), zone, 6)).toEqual({ allowed: true, sentToday: 0 });
    expect(asFoundAllowance({ sentDay: null, sentToday: 0 }, new Date("2026-12-02T05:30:00Z"), zone, 6).allowed).toBe(true);
  });
});
