import { readFileSync } from "node:fs";
import path from "node:path";

export type MetricKind = "bytes" | "timing";
export type Metric = { id: string; title?: string; kind: MetricKind; budget: number; unit: "bytes" | "ms" };
export type Surface = { id: string; title?: string; pending?: string; metrics: Metric[] };
export type Budgets = { surfaces: Surface[] };
export type Status = "pass" | "fail" | "pending";
export type Result = {
  surface: string;
  metric: string;
  kind: MetricKind;
  unit: "bytes" | "ms";
  measured: number | null;
  budget: number;
  status: Status;
};

/** A timing metric fails only above its budget plus this share. */
export const TIMING_TOLERANCE = 0.15;

export function loadBudgets(file = path.join(__dirname, "budgets.json")): Budgets {
  return JSON.parse(readFileSync(file, "utf8")) as Budgets;
}

export function median(values: number[]): number {
  if (values.length === 0) throw new Error("median of no values");
  const sorted = [...values].sort((a, b) => a - b);
  const mid = Math.floor(sorted.length / 2);
  return sorted.length % 2 === 1 ? sorted[mid] : (sorted[mid - 1] + sorted[mid]) / 2;
}

/**
 * Judges the runs against the budgets. `measured` is the median of the runs.
 * A bytes metric fails on any overage; a timing metric fails above the budget
 * plus 15 percent. A surface marked pending is reported as pending and needs
 * no runs; any other surface without runs is an error, not a pass.
 */
export function evaluate(budgets: Budgets, runs: Record<string, Record<string, number[]>>): Result[] {
  const results: Result[] = [];
  for (const surface of budgets.surfaces) {
    for (const metric of surface.metrics) {
      const base = { surface: surface.id, metric: metric.id, kind: metric.kind, unit: metric.unit, budget: metric.budget };
      if (surface.pending) {
        results.push({ ...base, measured: null, status: "pending" });
        continue;
      }
      const values = runs[surface.id]?.[metric.id];
      if (!values || values.length === 0) throw new Error(`no runs for ${surface.id} / ${metric.id}`);
      const measured = median(values);
      const limit = metric.kind === "bytes" ? metric.budget : metric.budget * (1 + TIMING_TOLERANCE);
      results.push({ ...base, measured, status: measured > limit ? "fail" : "pass" });
    }
  }
  return results;
}
