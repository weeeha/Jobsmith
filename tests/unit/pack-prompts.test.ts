import { describe, expect, it } from "vitest";
import { withAddendum } from "@/lib/packs/prompts";

describe("withAddendum", () => {
  it("appends after exactly one blank line", () => {
    expect(withAddendum("A", "B")).toBe("A\n\nB");
  });

  it("returns the instructions unchanged for an empty or blank addendum", () => {
    expect(withAddendum("A", "")).toBe("A");
    expect(withAddendum("A", "  \n ")).toBe("A");
  });

  it("trims the addendum", () => {
    expect(withAddendum("A", "  B \n")).toBe("A\n\nB");
  });
});
