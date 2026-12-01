import { describe, expect, it } from "vitest";
import { STAGE_KIND_LIST } from "@/lib/pipeline/kinds";

describe("STAGE_KIND_LIST", () => {
  it("lists the seven kinds in board-column order", () => {
    expect([...STAGE_KIND_LIST]).toEqual([
      "saved",
      "applied",
      "recruiter_screen",
      "hiring_manager",
      "portfolio_case",
      "panel_final",
      "offer",
    ]);
  });

  it("has a unique entry for every kind", () => {
    expect(new Set(STAGE_KIND_LIST).size).toBe(STAGE_KIND_LIST.length);
  });
});
