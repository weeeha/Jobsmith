import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { diffUnits } from "@/lib/compare/diff";
import { unitsForDiff } from "@/lib/compare/units";
import { WHATS_NEW_MAX_LINES, whatsNew } from "@/lib/compare/whats-new";

const fixture = (name: string) => readFileSync(join(__dirname, "../fixtures/research", name), "utf8").replace(/\n$/, "");
const v1 = fixture("nw-research-v1.md");
const v2 = fixture("nw-research-v2.md");

describe("whatsNew", () => {
  it("whatsNew orders rule 1, 2, 3, 4, 5 then 6 and stops at 12 lines in that order", () => {
    const heads = (prefix: string, n: number) => Array.from({ length: n }, (_, i) => `## ${prefix}${i}\n`).join("\n");
    const out = whatsNew({
      previousBody: `## Keep\n\nHeadcount: 1,200\n\n${heads("Old", 8)}`,
      nextBody: `## Keep\n\nHeadcount: 1,450 and new words\n\n${heads("New", 8)}\nSee https://a.example\n`,
      personNames: [],
    });
    expect(out).toHaveLength(WHATS_NEW_MAX_LINES);
    expect(out.map((l) => l.rule)).toEqual([...Array(8).fill("new_section"), ...Array(4).fill("removed_section")]);

    const mixed = whatsNew({
      previousBody: "## Product\n\nHeadcount: 1,200\n\n## Pricing\n\nplans\n",
      nextBody: "## Product\n\nHeadcount: 1,450\n\nDana Reyes joined. https://x.example/a\n\n## Funding\n",
      personNames: ["Dana Reyes"],
    });
    expect(mixed.map((l) => l.rule)).toEqual([
      "new_section",
      "removed_section",
      "people",
      "number",
      "sources",
      "changed_section",
    ]);
  });

  it("the v1 to v2 research fixtures give: a new section, the headcount line, the people line, a sources line and changed sections, and nothing that is not in the diff", () => {
    const lines = whatsNew({ previousBody: v1, nextBody: v2, personNames: ["Dana Reyes"] });
    const text = lines.map((l) => l.text);
    expect(text).toContain("New section: Funding.");
    expect(text).toContain("Removed section: Pricing.");
    expect(text).toContain("Headcount: 1,200 to 1,450.");
    expect(text.filter((t) => t.includes("Dana Reyes"))).toEqual(["Now mentions Dana Reyes."]);
    expect(text).toContain("2 new sources: finance.example.org, careers.example.net.");
    expect(lines.filter((l) => l.rule === "changed_section").length).toBeGreaterThanOrEqual(2);
    expect(lines.length).toBeLessThanOrEqual(WHATS_NEW_MAX_LINES);

    // Every line must correspond to a real change in the unit diff (spec principle 24).
    const diff = diffUnits(unitsForDiff(v1), unitsForDiff(v2));
    if (!diff.ok) throw new Error("fixtures should diff");
    const changes = diff.rows.filter((r) => r.type === "change");
    const added = changes.flatMap((r) => (r.type === "change" ? r.added : [])).join("");
    const removed = changes.flatMap((r) => (r.type === "change" ? r.removed : [])).join("");
    for (const line of lines) {
      if (line.rule === "new_section") expect(added).toContain(`## ${line.text.slice("New section: ".length, -1)}`);
      if (line.rule === "removed_section") expect(removed).toContain(`## ${line.text.slice("Removed section: ".length, -1)}`);
      if (line.rule === "people") expect(added).toContain(line.text.replace(/^Now mentions /, "").replace(/\.$/, ""));
      if (line.rule === "number") {
        const m = /: (\S+) to (\S+)\.$/.exec(line.text);
        expect(removed).toContain(m![1]);
        expect(added).toContain(m![2]);
      }
      if (line.rule === "sources") {
        const hosts = line.text.replace(/^\d+ new sources?: /, "").replace(/\.$/, "").split(", ");
        for (const h of hosts) expect(added).toContain(h);
      }
      if (line.rule === "changed_section") {
        const name = line.text.split(":")[0];
        expect(diff.rows.some((r) => r.type === "change")).toBe(true);
        expect(v2 + v1).toContain(`## ${name}`);
      }
    }
    expect(text.some((t) => /Customers|Founded|Priya|Tomas/.test(t))).toBe(false);
  });

  it("a document with identical text gives []; a change of only whitespace gives []", () => {
    expect(whatsNew({ previousBody: v1, nextBody: v1, personNames: ["Dana Reyes"] })).toEqual([]);
    expect(whatsNew({ previousBody: "## A\n\nsome   text\n", nextBody: "## A\n\nsome text \n", personNames: [] })).toEqual([]);
    expect(whatsNew({ previousBody: "## A\n\nsome text", nextBody: "## A\n\nsome text\n\n", personNames: [] })).toEqual([]);
  });

  it("returns [] for the diff-based rules when the documents are too different to diff", () => {
    const a = Array.from({ length: 4000 }, (_, i) => `line a${i}`).join("\n");
    const b = Array.from({ length: 4000 }, (_, i) => `line b${i}`).join("\n");
    const out = whatsNew({ previousBody: a, nextBody: b, personNames: [] });
    expect(out.every((l) => l.rule !== "number" && l.rule !== "changed_section")).toBe(true);
  });
});
