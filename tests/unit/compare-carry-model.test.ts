import { describe, expect, it } from "vitest";
import { buildCarryModel, canCarry } from "@/lib/compare/carry-model";
import { applyChoices } from "@/lib/compare/choices";

describe("buildCarryModel", () => {
  it.each([
    [4, 1, "4 of your edits apply cleanly. 1 needs a choice."],
    [1, 0, "1 of your edits applies cleanly. Nothing needs a choice."],
    [2, 0, "2 of your edits apply cleanly. Nothing needs a choice."],
    [3, 2, "3 of your edits apply cleanly. 2 need a choice."],
    [0, 1, "0 of your edits apply cleanly. 1 needs a choice."],
  ])("summary for %i clean and %i open", (clean, open, text) => {
    // Build bodies with `clean + open` separated edit regions; the last `open` collide.
    const total = clean + open;
    const rows = Array.from({ length: total }, (_, i) => `line ${i}`);
    const base = rows.join("\n\nsep\n\n");
    const mine = rows.map((r) => `${r} mine`).join("\n\nsep\n\n");
    const theirs = rows.map((r, i) => (i >= clean ? `${r} theirs` : r)).join("\n\nsep\n\n");
    const model = buildCarryModel({ version: 2, bodyMd: mine, sourceBodyMd: base }, { bodyMd: theirs });
    expect(model.mode).toBe("three_way");
    expect(model.cleanEdits).toBe(clean);
    expect(model.open).toBe(open);
    expect(model.summary).toBe(text);
  });

  it("uses three_way when sourceBodyMd is not null and two_way when it is null", () => {
    expect(buildCarryModel({ version: 2, bodyMd: "a\nb", sourceBodyMd: "a\nB" }, { bodyMd: "a\nB!" }).mode).toBe("three_way");
    expect(buildCarryModel({ version: 2, bodyMd: "a\nb", sourceBodyMd: null }, { bodyMd: "a\nB!" }).mode).toBe("two_way");
  });

  it("two-way summary names the version and counts the changes", () => {
    const model = buildCarryModel(
      { version: 3, bodyMd: "a\nb\nc\nd\ne\nf\ng", sourceBodyMd: null },
      { bodyMd: "A\nb\nC\nd\nE\nf\ng" },
    );
    expect(model.open).toBe(3);
    expect(model.cleanEdits).toBe(0);
    expect(model.summary).toBe(
      "Version 3 has no saved original, so the app cannot tell which side changed what. 3 changes are yours to pick, and each starts on the new text.",
    );
  });

  it("the merged body of an all-'theirs' two-way resolution equals b's body exactly", () => {
    const b = "# CV\n- one!\n- two\n- four";
    const model = buildCarryModel({ version: 1, bodyMd: "# CV\n- one\n- two\n- three", sourceBodyMd: null }, { bodyMd: b });
    const r = applyChoices(model.chunks, {});
    expect(r.ok && r.data.body).toBe(b);
  });

  it("a three-way carry keeps both people's changes", () => {
    const model = buildCarryModel(
      { version: 2, bodyMd: "# CV\n- one edited\n- two\n- three", sourceBodyMd: "# CV\n- one\n- two\n- three" },
      { bodyMd: "# CV\n- one\n- two\n- three updated" },
    );
    expect(model.open).toBe(0);
    const r = applyChoices(model.chunks, {});
    expect(r.ok && r.data.body).toBe("# CV\n- one edited\n- two\n- three updated");
  });
});

describe("canCarry", () => {
  const at = new Date("2026-01-01T00:00:00Z");
  const v = (version: number, origin: "pushed" | "pasted" | "manual" | "generated", edited: boolean) => ({
    version,
    origin,
    editedAt: edited ? at : null,
  });

  it("is false when a has no editedAt", () => {
    expect(canCarry([v(1, "pushed", false), v(2, "pushed", false)], 1, 2)).toBe(false);
  });

  it("is false when b is not the latest", () => {
    expect(canCarry([v(1, "pushed", true), v(2, "pushed", false), v(3, "pushed", false)], 1, 2)).toBe(false);
  });

  it("is false when b is not newer than a", () => {
    expect(canCarry([v(1, "pushed", true), v(2, "pushed", true)], 2, 1)).toBe(false);
  });

  it("is false for a b with origin manual and true for pushed, pasted and generated", () => {
    expect(canCarry([v(1, "pushed", true), v(2, "manual", true)], 1, 2)).toBe(false);
    for (const origin of ["pushed", "pasted", "generated"] as const) {
      expect(canCarry([v(1, "pushed", true), v(2, origin, false)], 1, 2)).toBe(true);
    }
  });

  it("is false for a version number that does not exist", () => {
    expect(canCarry([v(1, "pushed", true)], 1, 2)).toBe(false);
  });
});
