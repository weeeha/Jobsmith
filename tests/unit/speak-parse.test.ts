import { describe, expect, it } from "vitest";
import { parseSpeakingSheet } from "@/lib/speak/parse";
import { speakItemKey } from "@/lib/speak/keys";

describe("parseSpeakingSheet", () => {
  it("reads words with and without a note and keeps the capital syllable", () => {
    const { items, warnings } = parseSpeakingSheet(
      "## Words\n\n- stakeholder | STAKE-hold-er | The second half is quick and light.\n- iterate | IT-er-ate\n",
    );
    expect(warnings).toEqual([]);
    expect(items).toEqual([
      { kind: "word", group: null, position: 0, text: "stakeholder", detail: "STAKE-hold-er", note: "The second half is quick and light.", itemKey: speakItemKey("word", "stakeholder") },
      { kind: "word", group: null, position: 1, text: "iterate", detail: "IT-er-ate", note: null, itemKey: speakItemKey("word", "iterate") },
    ]);
  });

  it("keeps a phrase's group and gives lines before any group none", () => {
    const { items } = parseSpeakingSheet("## Phrases\n- Here is the short version.\n### Bridge\n- That led to the next problem.\n- Which is why we changed course.\n");
    expect(items.map((i) => [i.group, i.text])).toEqual([
      [null, "Here is the short version."],
      ["Bridge", "That led to the next problem."],
      ["Bridge", "Which is why we changed course."],
    ]);
  });

  it("splits fixes on -> and on the arrow sign and keys them on the clean side", () => {
    const { items } = parseSpeakingSheet("## Fixes\n- I was, like, owning it -> I owned it.\n- We kind of shipped → We shipped.\n");
    expect(items.map((i) => [i.detail, i.text])).toEqual([
      ["I was, like, owning it", "I owned it."],
      ["We kind of shipped", "We shipped."],
    ]);
    expect(items[0].itemKey).toBe(speakItemKey("fix", "I owned it"));
  });

  it("returns the good lines of a mixed sheet and a warning for each bad one", () => {
    const { items, warnings } = parseSpeakingSheet(
      "# Sheet\n## Words\n- suite | SWEET\n- no respelling here\n## Notes\n- ignored\n- also ignored\n## Fixes\n- no arrow at all\n- Um, so -> So.\n",
    );
    expect(items.map((i) => i.text)).toEqual(["suite", "So."]);
    expect(warnings.map((w) => [w.code, w.line])).toEqual([
      ["bad_word_line", 4],
      ["unknown_heading", 5],
      ["bad_fix_line", 9],
    ]);
  });

  it("flags a line over 500 characters and skips it", () => {
    const { items, warnings } = parseSpeakingSheet(`## Phrases\n- ${"a".repeat(501)}\n`);
    expect(items).toEqual([]);
    expect(warnings[0].code).toBe("too_long");
  });

  it("an empty body returns nothing", () => {
    expect(parseSpeakingSheet("")).toEqual({ items: [], warnings: [] });
  });

  it("positions run across the three sections", () => {
    const { items } = parseSpeakingSheet("## Words\n- a | A\n## Phrases\n- b\n## Fixes\n- c -> d\n");
    expect(items.map((i) => [i.kind, i.position])).toEqual([["word", 0], ["phrase", 1], ["fix", 2]]);
  });
});

describe("speakItemKey", () => {
  it("ignores case and punctuation and keeps kinds apart", () => {
    expect(speakItemKey("phrase", "Here is the short version.")).toBe(speakItemKey("phrase", "here is the short version"));
    expect(speakItemKey("word", "suite")).not.toBe(speakItemKey("phrase", "suite"));
    expect(speakItemKey("word", "suite")).toMatch(/^word:[0-9a-f]{16}$/);
  });
});
