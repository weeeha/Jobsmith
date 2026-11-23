import { afterEach, describe, expect, it, vi } from "vitest";
import { DrizzleQueryError } from "drizzle-orm";
import { formatPassLine, formatScanLine, logFeedError, logPass, logScan, type ScanLogFields } from "@/lib/feed/log";

const report: ScanLogFields = {
  sourceId: "00000000-0000-4000-8000-000000000001",
  kind: "company",
  host: "boards-api.greenhouse.io",
  outcome: "partial",
  errorCode: "timeout",
  requests: 3,
  listed: 42,
  newItems: 5,
  changedItems: 1,
  missingItems: 2,
  expiredItems: 1,
  filteredOut: 4,
  details: 3,
  ms: 1234,
};

afterEach(() => {
  vi.restoreAllMocks();
});

describe("formatScanLine", () => {
  it("starts with [feed] and carries source id, kind, host, trigger, outcome, error code, counts, requests and ms", () => {
    const line = formatScanLine(report, "cron");
    expect(line.startsWith("[feed] ")).toBe(true);
    for (const part of [
      "source=00000000-0000-4000-8000-000000000001",
      "kind=company",
      "host=boards-api.greenhouse.io",
      "trigger=cron",
      "outcome=partial",
      "error=timeout",
      "listed=42",
      "new=5",
      "changed=1",
      "missing=2",
      "expired=1",
      "filtered=4",
      "details=3",
      "requests=3",
      "ms=1234",
    ]) {
      expect(line).toContain(part);
    }
  });

  it("never contains a role title, a path or a query string", () => {
    const title = "Senior Product Designer";
    const line = formatScanLine({ ...report, host: "boards.example.com/northwind/jobs/4000000001?token=abc#x" }, "manual");
    expect(line).not.toContain(title);
    expect(line).not.toContain("/northwind");
    expect(line).not.toContain("?token");
    expect(line).not.toContain("#x");
    expect(line).toContain("host=boards.example.com ");
  });

  it("writes - for a missing host and error", () => {
    expect(formatScanLine({ ...report, host: null, errorCode: null }, "home")).toContain("host=- trigger=home outcome=partial error=- ");
  });

  it("logScan and logPass print one line each", () => {
    const info = vi.spyOn(console, "info").mockImplementation(() => {});
    logScan(report, "cron");
    logPass({ trigger: "cron", started: 3, skipped: 1, leftDue: 2, scoresReserved: 4, scoresRefused: 1, ms: 900 });
    expect(info).toHaveBeenCalledTimes(2);
    expect(String(info.mock.calls[0]![0])).toContain("[feed] source=");
  });
});

describe("formatPassLine", () => {
  it("carries started, skipped, leftDue, scoresReserved and scoresRefused", () => {
    const line = formatPassLine({ trigger: "command", started: 3, skipped: 1, leftDue: 2, scoresReserved: 4, scoresRefused: 1, ms: 900 });
    expect(line).toBe("[feed] pass trigger=command started=3 skipped=1 left_due=2 scores_reserved=4 scores_refused=1 ms=900");
  });
});

describe("logFeedError", () => {
  it("writes constructor name plus Postgres code and constraint only", () => {
    const error = vi.spyOn(console, "error").mockImplementation(() => {});
    const secret = "Senior Product Designer at Northwind";
    const cause = Object.assign(new Error(`duplicate key ${secret}`), { code: "23505", constraint: "feed_item_source_external_unique" });
    logFeedError("source-1", new DrizzleQueryError(`insert into feed_item values ('${secret}')`, [secret], cause));
    expect(error).toHaveBeenCalledWith("[feed]", "source-1", "DrizzleQueryError", { code: "23505", constraint: "feed_item_source_external_unique" });
    expect(JSON.stringify(error.mock.calls)).not.toContain(secret);
  });

  it("logs only the constructor name for any other error", () => {
    const error = vi.spyOn(console, "error").mockImplementation(() => {});
    logFeedError(null, new TypeError("has a title in it"));
    expect(error).toHaveBeenCalledWith("[feed]", "-", "TypeError");
  });
});
