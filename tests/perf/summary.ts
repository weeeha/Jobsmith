import type { Result } from "./budget";

function format(value: number | null, unit: "bytes" | "ms"): string {
  if (value === null) return "not measured";
  if (unit === "ms") return `${Math.round(value).toLocaleString("en-US")} ms`;
  return value >= 1_000_000 ? `${(value / 1_000_000).toFixed(1)} MB` : `${(value / 1000).toFixed(1)} KB`;
}

/** A Markdown table for $GITHUB_STEP_SUMMARY: every surface and metric with measured, budget and status. */
export function renderSummary(results: Result[]): string {
  const rows = results.map((r) => {
    const limit = r.kind === "timing" ? `${format(r.budget, r.unit)} (+15%)` : format(r.budget, r.unit);
    return `| ${r.surface} | ${r.metric} | ${format(r.measured, r.unit)} | ${limit} | ${r.status} |`;
  });
  return ["| Surface | Metric | Measured (median) | Budget | Status |", "| --- | --- | --- | --- | --- |", ...rows, ""].join("\n");
}
