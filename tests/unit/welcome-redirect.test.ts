import { describe, expect, it } from "vitest";
import { needsWelcome } from "@/lib/onboarding/welcome";

const done = new Date("2026-11-22T10:00:00Z");

describe("needsWelcome", () => {
  it("sends a hosted account that has not onboarded away from the app", () => {
    expect(needsWelcome({ hosted: true, onboardedAt: null, pathname: "/board" })).toBe(true);
    expect(needsWelcome({ hosted: true, onboardedAt: null, pathname: "/" })).toBe(true);
    expect(needsWelcome({ hosted: true, onboardedAt: null, pathname: "/jobs/northwind-designer" })).toBe(true);
  });

  it("leaves the welcome page and Settings alone", () => {
    expect(needsWelcome({ hosted: true, onboardedAt: null, pathname: "/welcome" })).toBe(false);
    expect(needsWelcome({ hosted: true, onboardedAt: null, pathname: "/welcome/" })).toBe(false);
    expect(needsWelcome({ hosted: true, onboardedAt: null, pathname: "/settings" })).toBe(false);
    expect(needsWelcome({ hosted: true, onboardedAt: null, pathname: "/settings/export" })).toBe(false);
  });

  it("does not mistake a path that only starts with the same letters", () => {
    expect(needsWelcome({ hosted: true, onboardedAt: null, pathname: "/settingsx" })).toBe(true);
    expect(needsWelcome({ hosted: true, onboardedAt: null, pathname: "/welcome-back" })).toBe(true);
  });

  it("never forces a self-hosted copy", () => {
    expect(needsWelcome({ hosted: false, onboardedAt: null, pathname: "/board" })).toBe(false);
  });

  it("lets an onboarded account through", () => {
    expect(needsWelcome({ hosted: true, onboardedAt: done, pathname: "/board" })).toBe(false);
  });
});
