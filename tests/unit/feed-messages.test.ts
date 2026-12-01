import { describe, expect, it } from "vitest";
import { HEALTH_REASONS, SCAN_ERROR_CODES, UNSUPPORTED_MESSAGES, readerLabel, trackResultLine, warningLine } from "@/lib/feed/messages";
import { UNSUPPORTED_CODES } from "@/lib/feed/values";

describe("HEALTH_REASONS", () => {
  it("maps the named codes to the five words and every other code to unreadable answer", () => {
    expect(HEALTH_REASONS.not_found).toBe("not found");
    expect(HEALTH_REASONS.timeout).toBe("timed out");
    expect(HEALTH_REASONS.rate_limited).toBe("the site asked Jobsmith to slow down");
    for (const code of ["blocked_address", "blocked_port", "blocked_scheme"] as const) expect(HEALTH_REASONS[code]).toBe("blocked address");
    for (const code of ["http_error", "network_error", "unsupported_type", "too_large", "unreadable", "dns_failed", "too_many_redirects"] as const) {
      expect(HEALTH_REASONS[code]).toBe("unreadable answer");
    }
    expect(new Set(Object.values(HEALTH_REASONS))).toEqual(
      new Set(["not found", "timed out", "the site asked Jobsmith to slow down", "blocked address", "unreadable answer"]),
    );
  });

  it("has a reason for every scan error code", () => {
    for (const code of SCAN_ERROR_CODES) expect(HEALTH_REASONS[code]).toBeTruthy();
  });
});

describe("UNSUPPORTED_MESSAGES", () => {
  it("has a sentence for each unsupported code and no exclamation mark", () => {
    for (const code of UNSUPPORTED_CODES) {
      expect(UNSUPPORTED_MESSAGES[code]).toMatch(/\.$/);
      expect(UNSUPPORTED_MESSAGES[code]).not.toContain("!");
    }
    expect(UNSUPPORTED_MESSAGES.no_link).toBe("Add a link to this company's jobs.");
  });
});

describe("copy lines", () => {
  it("warningLine writes the clock time in the zone", () => {
    expect(warningLine(new Date("2026-11-21T19:00:00Z"), "UTC")).toBe("Last check failed. Trying again at 19:00.");
    expect(warningLine(new Date("2026-11-21T19:00:00Z"), "America/Toronto")).toBe("Last check failed. Trying again at 14:00.");
  });

  it("trackResultLine counts roles and matches", () => {
    expect(trackResultLine(42, 3)).toBe("Found 42 open roles. 3 match your filters.");
    expect(trackResultLine(1, 1)).toBe("Found 1 open role. 1 matches your filters.");
    expect(trackResultLine(5, 0)).toBe("Found 5 open roles. 0 match your filters.");
  });

  it("readerLabel names the reader", () => {
    expect(readerLabel({ atsKind: "greenhouse", embedFound: false })).toBe("Greenhouse board");
    expect(readerLabel({ atsKind: "ashby", embedFound: false })).toBe("Ashby board");
    expect(readerLabel({ atsKind: "lever", embedFound: false })).toBe("Lever board");
    expect(readerLabel({ atsKind: "other", embedFound: false })).toBe("Careers page");
    expect(readerLabel({ atsKind: null, embedFound: false })).toBe("Careers page");
    expect(readerLabel({ atsKind: "greenhouse", embedFound: true })).toBe("Careers page, Greenhouse board found");
  });
});
