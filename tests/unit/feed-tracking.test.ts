import { describe, expect, it } from "vitest";
import { trackingView } from "@/lib/feed/tracking";
import type { CompanyRow, FeedSourceRow } from "@/lib/db/scoped";

const NOW = new Date("2026-11-21T14:00:00Z");
const source = (over: Partial<FeedSourceRow> = {}): FeedSourceRow =>
  ({
    id: "s1",
    kind: "company",
    health: "ok",
    errorCode: null,
    listedCount: 42,
    lastScanAt: NOW,
    nextScanAt: new Date("2026-11-21T20:00:00Z"),
    ...over,
  }) as FeedSourceRow;
const company = (over: Partial<CompanyRow> = {}): CompanyRow => ({ id: "c1", name: "Northwind", atsKind: "greenhouse", careersUrl: null, ...over }) as CompanyRow;
const view = (s: Partial<FeedSourceRow> = {}, c: Partial<CompanyRow> = {}, extra: { matchingRoles?: number; canCheckNow?: boolean } = {}) =>
  trackingView({ source: source(s), company: company(c), matchingRoles: extra.matchingRoles ?? 3, canCheckNow: extra.canCheckNow ?? true, timeZone: "UTC" });

describe("trackingView", () => {
  it("open roles is listed_count and matching roles is the count handed in", () => {
    expect(view()).toMatchObject({ openRoles: 42, matchingRoles: 3, health: "ok", healthLine: null, canCheckNow: true });
  });

  it("the reader label follows ats_kind and an embed found", () => {
    expect(view().reader).toBe("Greenhouse board");
    expect(view({}, { atsKind: "ashby" }).reader).toBe("Ashby board");
    expect(view({}, { atsKind: "other", careersUrl: "https://x.example/careers" }).reader).toBe("Careers page");
    expect(view({}, { atsKind: "greenhouse", careersUrl: "https://x.example/careers" }).reader).toBe("Careers page, Greenhouse board found");
  });

  it("a warning says Last check failed with the retry time; a failing source shows the reason in words", () => {
    expect(view({ health: "warning", nextScanAt: new Date("2026-11-21T19:00:00Z") }).healthLine).toBe("Last check failed. Trying again at 19:00.");
    const failing = view({ health: "failing", errorCode: "not_found", nextScanAt: new Date("2026-11-21T19:00:00Z") }).healthLine;
    expect(failing).toBe("Checks keep failing: not found. Trying again at 19:00.");
    expect(failing).not.toContain("Last check failed");
  });

  it("an unsupported source shows its message and has no next scan", () => {
    const v = view({ health: "unsupported", errorCode: "script_rendered" }, { atsKind: "other", careersUrl: "https://x.example/careers" });
    expect(v.healthLine).toBe("This page builds its job list in the browser, which Jobsmith cannot read.");
    expect(v.nextScanAt).toBeNull();
    expect(v.openCareersUrl).toBe("https://x.example/careers");
  });
});
