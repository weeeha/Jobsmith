import { describe, expect, it } from "vitest";
import { parsePack, type Pack } from "@/lib/packs/schema";
import { boardColumns, columnFor, digitKind, labelFor, visibleKinds, vocabularyOf } from "@/lib/packs/vocabulary";
import { productDesignVocab } from "../helpers/packs";
import hiddenKind from "../fixtures/packs/hidden-kind.json";

function load(raw: unknown): Pack {
  const parsed = parsePack(raw);
  if (!parsed.ok) throw new Error("fixture invalid");
  return parsed.pack;
}

const hidden = vocabularyOf(load(hiddenKind));
const product = productDesignVocab();

describe("stage vocabulary", () => {
  it("vocabularyOf lists all seven kinds in kind order with label, column and hidden", () => {
    expect(product.stages.map((s) => s.kind)).toEqual([
      "saved",
      "applied",
      "recruiter_screen",
      "hiring_manager",
      "portfolio_case",
      "panel_final",
      "offer",
    ]);
    expect(labelFor(product, "portfolio_case")).toBe("Portfolio review");
    expect(columnFor(product, "portfolio_case")).toBe("Portfolio / case");
    expect(hidden.stages).toHaveLength(7);
    expect(hidden.stages.find((s) => s.kind === "portfolio_case")!.hidden).toBe(true);
  });

  it("visibleKinds drops a hidden kind and keeps kind order", () => {
    expect(visibleKinds(hidden)).toEqual(["saved", "applied", "recruiter_screen", "hiring_manager", "panel_final", "offer"]);
  });

  it("boardColumns adds a hidden kind while a card sits in it", () => {
    expect(boardColumns(hidden, [])).toHaveLength(6);
    expect(boardColumns(hidden, ["portfolio_case"])).toHaveLength(7);
    expect(boardColumns(hidden, ["portfolio_case"])[4]).toBe("portfolio_case");
  });

  it("digitKind numbers visible columns in order", () => {
    expect(digitKind(hidden, 5)).toBe("panel_final");
    expect(digitKind(hidden, 6)).toBe("offer");
    expect(digitKind(hidden, 7)).toBeNull();
    expect(digitKind(product, 5)).toBe("portfolio_case");
    expect(digitKind(product, 8)).toBeNull();
    expect(digitKind(product, 0)).toBeNull();
  });
});
