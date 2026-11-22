import { describe, expect, it } from "vitest";
import { demoProfileValues } from "@/lib/demo/profile-values";

describe("demoProfileValues", () => {
  it("marks the demo profile onboarded at the given time and keeps the text", () => {
    const now = new Date("2026-11-22T10:00:00Z");
    const values = demoProfileValues(now);
    expect(values.onboardedAt).toEqual(now);
    expect(values.headline).toBe("Product designer exploring new roles");
    expect(values.resumeMd).toContain("# Demo resume");
    expect(values.resumeMd).toContain("deleted after 24 hours");
  });
});
