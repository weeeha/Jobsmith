import { describe, expect, it } from "vitest";
import { needsTerms, pathAllowedWhilePending, utcDay } from "@/lib/legal/gate";

describe("needsTerms", () => {
  it("asks when hosted and the version differs", () => {
    expect(needsTerms(null, true, "2026-11-21")).toBe(true);
    expect(needsTerms("old", true, "2026-11-21")).toBe(true);
    expect(needsTerms("2026-11-21", true, "2026-11-21")).toBe(false);
  });
  it("never asks on a copy that is not hosted", () => {
    expect(needsTerms(null, false)).toBe(false);
    expect(needsTerms("old", false)).toBe(false);
  });
});

describe("pathAllowedWhilePending", () => {
  it("lets only the account areas through", () => {
    expect(pathAllowedWhilePending("/board")).toBe(false);
    expect(pathAllowedWhilePending("/jobs/northwind-designer")).toBe(false);
    expect(pathAllowedWhilePending("/settings")).toBe(true);
    expect(pathAllowedWhilePending("/settings/")).toBe(true);
    expect(pathAllowedWhilePending("/settings/export")).toBe(true);
    expect(pathAllowedWhilePending("/api/auth/sign-out")).toBe(true);
    expect(pathAllowedWhilePending("/settings/plan")).toBe(false);
  });
});

describe("utcDay", () => {
  it("is the UTC date", () => {
    expect(utcDay(new Date("2026-12-01T23:30:00-05:00"))).toBe("2026-12-02");
  });
});
