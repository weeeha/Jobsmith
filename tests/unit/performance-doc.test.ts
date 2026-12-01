import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import path from "node:path";
import { loadBudgets } from "../perf/budget";

const root = path.join(__dirname, "../..");
const doc = readFileSync(path.join(root, "docs/performance.md"), "utf8");
const workflow = readFileSync(path.join(root, ".github/workflows/perf.yml"), "utf8");

function budgetText(value: number, unit: "bytes" | "ms"): string {
  if (unit === "ms") return `${value.toLocaleString("en-US")} ms`;
  return value >= 1_000_000 ? `${value / 1_000_000} MB` : `${value / 1000} KB`;
}

describe("docs/performance.md", () => {
  it("lists each budget of budgets.json and names the CI job that measures it", () => {
    for (const surface of loadBudgets().surfaces) {
      for (const m of surface.metrics) {
        const row = doc.split("\n").find((l) => l.startsWith("|") && l.includes(`\`${surface.id}\``) && l.includes(`\`${m.id}\``));
        expect(row, `${surface.id} / ${m.id} has a row`).toBeDefined();
        expect(row, `${surface.id} / ${m.id} budget`).toContain(budgetText(m.budget, m.unit));
        expect(row, `${surface.id} / ${m.id} job`).toMatch(surface.pending ? /pending/i : /`perf` job/);
      }
    }
  });

  it("names the perf job that perf.yml defines", () => {
    expect(workflow).toMatch(/^ {2}perf:/m);
    expect(doc).toContain(".github/workflows/perf.yml");
  });

  it("states the conditions: slowed CPU, 10 Mbps, 40 ms, five runs, 15 percent", () => {
    for (const s of ["4 times", "10 Mbps", "40 ms", "median of 5", "15%"]) expect(doc, s).toContain(s);
  });

  it("says the Listen row is pending until the prep milestones", () => {
    expect(doc).toMatch(/Listen[^\n]*prep milestone 7/);
  });
});
