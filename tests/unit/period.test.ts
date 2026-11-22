import { describe, expect, it } from "vitest";
import { freePeriod, trialPeriod, utcDay, utcDayStart } from "@/lib/credits/period";

describe("period math", () => {
  it("ends a trial 14 days after it starts and a free period after 30", () => {
    const start = new Date("2026-11-01T10:00:00Z");
    expect(trialPeriod(start).end.toISOString()).toBe("2026-11-15T10:00:00.000Z");
    expect(trialPeriod(start).start).toEqual(start);
    expect(freePeriod(start).end.toISOString()).toBe("2026-12-01T10:00:00.000Z");
  });

  it("cuts the UTC day at midnight", () => {
    expect(utcDay(new Date("2026-11-01T23:59:59Z"))).toBe("2026-11-01");
    expect(utcDay(new Date("2026-11-02T00:00:00Z"))).toBe("2026-11-02");
    expect(utcDayStart(new Date("2026-11-01T23:59:59Z")).toISOString()).toBe("2026-11-01T00:00:00.000Z");
  });
});
