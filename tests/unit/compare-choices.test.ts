import { describe, expect, it } from "vitest";
import { applyChoices, firstUnresolved } from "@/lib/compare/choices";
import type { MergeChunk } from "@/lib/compare/merge";
import type { TwoWayChunk } from "@/lib/compare/two-way";

const u = (...lines: string[]) => lines.map((l) => `${l}\n`);

const conflictChunks = (): MergeChunk[] => [
  { type: "ok", units: u("# CV") },
  { type: "conflict", id: 1, base: u("- two"), mine: u("- two mine"), theirs: u("- two theirs") },
  { type: "ok", units: u("- three") },
];

function body(result: ReturnType<typeof applyChoices>): string {
  if (!result.ok) throw new Error(result.message);
  return result.data.body;
}

describe("applyChoices", () => {
  it("three-way: mine keeps mine, theirs keeps theirs, write uses the text, ok chunks stay", () => {
    expect(body(applyChoices(conflictChunks(), { 1: "mine" }))).toBe("# CV\n- two mine\n- three");
    expect(body(applyChoices(conflictChunks(), { 1: "theirs" }))).toBe("# CV\n- two theirs\n- three");
    expect(body(applyChoices(conflictChunks(), { 1: { write: "- two both" } }))).toBe("# CV\n- two both\n- three");
  });

  it("a written text gets a trailing newline when a chunk follows, and not at the very end", () => {
    expect(body(applyChoices(conflictChunks(), { 1: { write: "- a\n- b" } }))).toBe("# CV\n- a\n- b\n- three");
    const last: MergeChunk[] = [
      { type: "ok", units: u("# CV") },
      { type: "conflict", id: 1, base: u("- x"), mine: u("- m"), theirs: u("- t") },
    ];
    expect(body(applyChoices(last, { 1: { write: "- end" } }))).toBe("# CV\n- end");
  });

  it("an empty written text removes the section", () => {
    expect(body(applyChoices(conflictChunks(), { 1: { write: "" } }))).toBe("# CV\n- three");
  });

  it("returns unresolved while a three-way conflict has no choice", () => {
    const r = applyChoices(conflictChunks(), {});
    expect(r.ok).toBe(false);
    if (!r.ok) expect(r.code).toBe("unresolved");
  });

  it("two-way choices with no entry default to theirs", () => {
    const chunks: TwoWayChunk[] = [
      { type: "same", units: u("a") },
      { type: "choice", id: 1, mine: u("b"), theirs: u("B") },
      { type: "choice", id: 2, mine: u("c"), theirs: u("C") },
    ];
    expect(body(applyChoices(chunks, {}))).toBe("a\nB\nC");
    expect(body(applyChoices(chunks, { 2: "mine" }))).toBe("a\nB\nc");
    expect(firstUnresolved(chunks, {})).toBeNull();
  });
});

describe("firstUnresolved", () => {
  it("returns the lowest open conflict id, null when none", () => {
    const chunks: MergeChunk[] = [
      { type: "conflict", id: 2, base: [], mine: u("m2"), theirs: u("t2") },
      { type: "conflict", id: 1, base: [], mine: u("m1"), theirs: u("t1") },
      { type: "conflict", id: 3, base: [], mine: u("m3"), theirs: u("t3") },
    ];
    expect(firstUnresolved(chunks, {})).toBe(1);
    expect(firstUnresolved(chunks, { 1: "mine" })).toBe(2);
    expect(firstUnresolved(chunks, { 1: "mine", 2: "theirs", 3: "mine" })).toBeNull();
  });
});
