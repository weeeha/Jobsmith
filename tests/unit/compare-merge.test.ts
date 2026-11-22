import { describe, expect, it } from "vitest";
import { threeWayMerge, type MergeChunk } from "@/lib/compare/merge";

// Units as the compare code makes them: lines that keep their newline.
const u = (...lines: string[]) => lines.map((l) => `${l}\n`);
// A stored body has no trailing newline; unitsForDiff appends one before it
// splits, which this helper repeats until Milestone 21's units module lands.
const fromBody = (body: string) => (body + "\n").split(/(?<=\n)/);

function merged(chunks: MergeChunk[], pick: "mine" | "theirs" = "theirs"): string[] {
  return chunks.flatMap((c) => (c.type === "ok" ? c.units : c[pick]));
}

describe("threeWayMerge", () => {
  const base = u("# CV", "- one", "- two", "- three");

  it("clean: mine edits bullet 1, theirs edits bullet 3, both land", () => {
    const mine = u("# CV", "- one, edited", "- two", "- three");
    const theirs = u("# CV", "- one", "- two", "- three, updated");
    const r = threeWayMerge(base, mine, theirs);
    expect(r.conflicts).toBe(0);
    expect(r.cleanEdits).toBe(1);
    expect(r.chunks.every((c) => c.type === "ok")).toBe(true);
    expect(merged(r.chunks)).toEqual(u("# CV", "- one, edited", "- two", "- three, updated"));
  });

  it("conflict: both change bullet 2 differently", () => {
    const mine = u("# CV", "- one", "- two, mine", "- three");
    const theirs = u("# CV", "- one", "- two, theirs", "- three");
    const r = threeWayMerge(base, mine, theirs);
    expect(r.conflicts).toBe(1);
    expect(r.cleanEdits).toBe(0);
    const conflict = r.chunks.find((c) => c.type === "conflict");
    expect(conflict).toEqual({
      type: "conflict",
      id: 1,
      base: u("- two"),
      mine: u("- two, mine"),
      theirs: u("- two, theirs"),
    });
  });

  it("false conflict: both change bullet 2 to the same text", () => {
    const same = u("# CV", "- one", "- two, same", "- three");
    const r = threeWayMerge(base, same, same);
    expect(r.conflicts).toBe(0);
    expect(merged(r.chunks)).toEqual(same);
  });

  it("both sides delete the same line", () => {
    const gone = u("# CV", "- one", "- three");
    const r = threeWayMerge(base, gone, gone);
    expect(r.conflicts).toBe(0);
    expect(merged(r.chunks)).toEqual(gone);
  });

  it("one side deletes a line the other edited", () => {
    const mine = u("# CV", "- one", "- three");
    const theirs = u("# CV", "- one", "- two, edited", "- three");
    const r = threeWayMerge(base, mine, theirs);
    expect(r.conflicts).toBe(1);
  });

  it("adjacent edits (mine edits line 2, theirs edits line 3) do not conflict", () => {
    const mine = u("# CV", "- one", "- two, mine", "- three");
    const theirs = u("# CV", "- one", "- two", "- three, theirs");
    const r = threeWayMerge(base, mine, theirs);
    expect(r.conflicts).toBe(0);
    expect(merged(r.chunks)).toEqual(u("# CV", "- one", "- two, mine", "- three, theirs"));
  });

  it("an edit beside a generator insert applies both", () => {
    const mine = u("# CV", "- one", "- two, mine", "- three");
    const theirs = u("# CV", "- one", "- two", "- new bullet", "- three");
    const r = threeWayMerge(base, mine, theirs);
    expect(r.conflicts).toBe(0);
    expect(merged(r.chunks)).toEqual(u("# CV", "- one", "- two, mine", "- new bullet", "- three"));
  });

  it("counts 4 clean edits and 1 conflict when 5 of mine's regions change and one collides", () => {
    const b = u("a", "1", "b", "2", "c", "3", "d", "4", "e");
    const mine = u("A", "1", "B", "2", "C", "3", "D", "4", "E");
    const theirs = u("a", "1", "b", "2", "C-theirs", "3", "d", "4", "e");
    const r = threeWayMerge(b, mine, theirs);
    expect(r.conflicts).toBe(1);
    expect(r.cleanEdits).toBe(4);
  });

  it("a missing final newline gives no spurious conflict when units come from the appended-newline split", () => {
    const b = fromBody("# CV\n- one\n- two");
    const mine = fromBody("# CV\n- one edited\n- two");
    const theirs = fromBody("# CV\n- one\n- two\n- three");
    const r = threeWayMerge(b, mine, theirs);
    expect(r.conflicts).toBe(0);
    expect(merged(r.chunks).join("")).toBe("# CV\n- one edited\n- two\n- three\n");
  });

  it("identical mine and base returns theirs untouched with 0 clean edits", () => {
    const theirs = u("# CV", "- one", "- two", "- three, new", "- four");
    const r = threeWayMerge(base, base, theirs);
    expect(r.cleanEdits).toBe(0);
    expect(r.conflicts).toBe(0);
    expect(merged(r.chunks)).toEqual(theirs);
  });
});
