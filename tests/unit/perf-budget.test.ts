import { describe, expect, it } from "vitest";
import { evaluate, loadBudgets, median, type Budgets } from "../perf/budget";
import { renderSummary } from "../perf/summary";

const budgets: Budgets = {
  surfaces: [
    {
      id: "page",
      metrics: [
        { id: "js", kind: "bytes", budget: 1000, unit: "bytes" },
        { id: "lcp", kind: "timing", budget: 2000, unit: "ms" },
      ],
    },
    { id: "later", pending: "milestone 99", metrics: [{ id: "x", kind: "timing", budget: 10, unit: "ms" }] },
  ],
};
const runs = (js: number[], lcp: number[]) => ({ page: { js, lcp } });
const status = (r: ReturnType<typeof evaluate>, metric: string) => r.find((x) => x.metric === metric)?.status;

describe("median", () => {
  it("median of 5 is the middle value and median of 4 is the mean of the middle two", () => {
    expect(median([5, 1, 3, 2, 4])).toBe(3);
    expect(median([4, 1, 3, 2])).toBe(2.5);
  });
});

describe("evaluate", () => {
  it("a bytes metric fails on any overage and passes at the budget", () => {
    expect(status(evaluate(budgets, runs([1000], [100])), "js")).toBe("pass");
    expect(status(evaluate(budgets, runs([1001], [100])), "js")).toBe("fail");
  });

  it("a timing metric passes at +15% and fails above it", () => {
    expect(status(evaluate(budgets, runs([1], [2300])), "lcp")).toBe("pass");
    expect(status(evaluate(budgets, runs([1], [2301])), "lcp")).toBe("fail");
  });

  it("noise alone does not fail: one slow run in five leaves the median under the line", () => {
    const r = evaluate(budgets, runs([900, 900, 900, 900, 900], [1900, 1950, 9000, 1900, 2000]));
    expect(status(r, "lcp")).toBe("pass");
    expect(r.find((x) => x.metric === "lcp")?.measured).toBe(1950);
  });

  it("a surface marked pending needs no runs and is reported pending", () => {
    const r = evaluate(budgets, runs([1], [1]));
    expect(r.find((x) => x.surface === "later")).toMatchObject({ status: "pending", measured: null });
  });

  it("a surface that is not pending and has no runs is an error, not a pass", () => {
    expect(() => evaluate(budgets, { page: { js: [1] } })).toThrow(/no runs for page \/ lcp/);
  });
});

describe("renderSummary", () => {
  it("prints every surface and metric with measured, budget and status", () => {
    const text = renderSummary(evaluate(budgets, runs([900], [2400])));
    expect(text).toContain("| page | js | 0.9 KB | 1.0 KB | pass |");
    expect(text).toContain("| page | lcp | 2,400 ms | 2,000 ms (+15%) | fail |");
    expect(text).toContain("| later | x | not measured | 10 ms (+15%) | pending |");
  });
});

describe("budgets.json", () => {
  it("keeps the Listen and image rows, pending until their milestones merge", () => {
    const b = loadBudgets();
    const listen = b.surfaces.find((s) => s.id === "listen");
    expect(listen?.pending).toMatch(/prep milestone 7/);
    expect(listen?.metrics.map((m) => m.id)).toEqual(
      expect.arrayContaining(["js-transferred", "first-audible-cached", "first-audible-uncached", "gap-600-error", "gap-1400-error", "longest-task"]),
    );
    expect(b.surfaces.find((s) => s.id === "image")?.pending).toMatch(/milestone 33/);
    expect(b.surfaces.find((s) => s.id === "board-cold-load")?.pending).toBeUndefined();
  });
});
