import { describe, expect, it } from "vitest";
import { twoWayMerge } from "@/lib/compare/two-way";

const u = (...lines: string[]) => lines.map((l) => `${l}\n`);

describe("twoWayMerge", () => {
  it("every changed pair is a choice, unchanged runs are same chunks, ids count from 1", () => {
    const mine = u("# CV", "- one", "- two", "- three", "- four");
    const theirs = u("# CV", "- one!", "- two", "- three", "- four!");
    const r = twoWayMerge(mine, theirs);
    expect(r.choices).toBe(2);
    expect(r.chunks).toEqual([
      { type: "same", units: u("# CV") },
      { type: "choice", id: 1, mine: u("- one"), theirs: u("- one!") },
      { type: "same", units: u("- two", "- three") },
      { type: "choice", id: 2, mine: u("- four"), theirs: u("- four!") },
    ]);
  });

  it("identical texts give one same chunk and no choices", () => {
    const r = twoWayMerge(u("a", "b"), u("a", "b"));
    expect(r).toEqual({ chunks: [{ type: "same", units: u("a", "b") }], choices: 0 });
  });

  it("an insert and a delete are choices with an empty side", () => {
    const r = twoWayMerge(u("a", "b"), u("a", "x", "b"));
    expect(r.choices).toBe(1);
    expect(r.chunks[1]).toEqual({ type: "choice", id: 1, mine: [], theirs: u("x") });
  });
});
