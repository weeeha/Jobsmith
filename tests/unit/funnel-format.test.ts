import { describe, expect, it } from "vitest";
import { formatIsoDate } from "@/lib/funnel/format";

describe("funnel format", () => {
  it("formatIsoDate uses fixed month names", () => {
    expect(formatIsoDate("2026-09-01")).toBe("1 Sep 2026");
    expect(formatIsoDate("2026-12-25")).toBe("25 Dec 2026");
  });
  it("leaves text that is not a date as it is", () => {
    expect(formatIsoDate("soon")).toBe("soon");
  });
});
