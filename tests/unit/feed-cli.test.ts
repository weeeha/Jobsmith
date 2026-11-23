import { describe, expect, it } from "vitest";
import { formatReportLine, parseFeedScanArgs } from "@/lib/feed/cli";
import type { ScanReport } from "@/lib/feed/scan";

describe("parseFeedScanArgs", () => {
  it("defaults to 600 seconds and clamps 5000 to 3600", () => {
    expect(parseFeedScanArgs([])).toEqual({ budgetMs: 600_000, userEmail: null, sourceId: null });
    expect(parseFeedScanArgs(["--budget-seconds", "5000"]).budgetMs).toBe(3_600_000);
    expect(parseFeedScanArgs(["--budget-seconds", "90"]).budgetMs).toBe(90_000);
  });

  it("reads --user <email> and --source <id>", () => {
    expect(parseFeedScanArgs(["--user", "me@example.com", "--source", "abc"])).toMatchObject({ userEmail: "me@example.com", sourceId: "abc" });
  });

  it("rejects --budget-seconds abc, a missing value and an unknown flag", () => {
    expect(() => parseFeedScanArgs(["--budget-seconds", "abc"])).toThrow(/whole number/);
    expect(() => parseFeedScanArgs(["--budget-seconds", "0"])).toThrow(/whole number/);
    expect(() => parseFeedScanArgs(["--user"])).toThrow(/needs a value/);
    expect(() => parseFeedScanArgs(["--bogus"])).toThrow(/Unknown argument/);
  });
});

describe("formatReportLine", () => {
  it("prints one line per source with outcome, counts and ms and no role title", () => {
    const report: ScanReport = {
      sourceId: "s1",
      kind: "company",
      host: "boards-api.greenhouse.io",
      outcome: "ok",
      errorCode: null,
      requests: 4,
      listed: 5,
      newItems: 2,
      changedItems: 1,
      missingItems: 0,
      expiredItems: 0,
      filteredOut: 1,
      details: 3,
      ms: 812,
      retryAfterSeconds: null,
    };
    const line = formatReportLine(report);
    expect(line.split("\n")).toHaveLength(1);
    expect(line).toContain("trigger=command");
    expect(line).toContain("outcome=ok");
    expect(line).toContain("new=2");
    expect(line).toContain("ms=812");
    expect(line).not.toContain("Designer");
  });
});
