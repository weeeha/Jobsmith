import { describe, expect, it } from "vitest";
import { keyToAction } from "@/lib/board/keys";
import { parsePack } from "@/lib/packs/schema";
import { vocabularyOf } from "@/lib/packs/vocabulary";
import { productDesignVocab } from "../helpers/packs";
import hiddenKind from "../fixtures/packs/hidden-kind.json";

const product = productDesignVocab();
const parsed = parsePack(hiddenKind);
if (!parsed.ok) throw new Error("fixture invalid");
const hidden = vocabularyOf(parsed.pack);

describe("keyToAction", () => {
  it("maps 1 through 7 to the seven kinds in column order", () => {
    const kinds = ["saved", "applied", "recruiter_screen", "hiring_manager", "portfolio_case", "panel_final", "offer"];
    ["1", "2", "3", "4", "5", "6", "7"].forEach((key, index) => {
      expect(keyToAction(key, product)).toEqual({ type: "move", kind: kinds[index] });
    });
  });

  it("digit 5 moves to portfolio_case under product design and to panel_final when it is hidden", () => {
    expect(keyToAction("5", product)).toEqual({ type: "move", kind: "portfolio_case" });
    expect(keyToAction("5", hidden)).toEqual({ type: "move", kind: "panel_final" });
  });

  it("digits beyond the visible count return null", () => {
    ["0", "8", "9"].forEach((key) => expect(keyToAction(key, product)).toBeNull());
    expect(keyToAction("7", hidden)).toBeNull();
    expect(keyToAction("6", hidden)).toEqual({ type: "move", kind: "offer" });
  });

  it("c and C still close", () => {
    expect(keyToAction("c", product)).toEqual({ type: "close" });
    expect(keyToAction("C", hidden)).toEqual({ type: "close" });
  });

  it("returns null for other keys and multi-character strings", () => {
    expect(keyToAction("Enter", product)).toBeNull();
    expect(keyToAction(" ", product)).toBeNull();
    expect(keyToAction("10", product)).toBeNull();
  });
});
