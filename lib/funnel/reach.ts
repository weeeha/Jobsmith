import { STAGE_KIND_LIST, type StageKind } from "@/lib/pipeline/kinds";
import { OPPORTUNITY_SOURCES, type OpportunitySource } from "@/lib/pipeline/values";
import { makeConversion, type Conversion, type FunnelJobRow, type FunnelStageRow, type JobFacts } from "./types";

export const REACH_KINDS: readonly (StageKind | "accepted")[] = [...STAGE_KIND_LIST, "accepted"];

export const REACH_LABELS: Record<StageKind | "accepted", string> = {
  saved: "Saved",
  applied: "Applied",
  recruiter_screen: "Recruiter screen",
  hiring_manager: "Hiring manager",
  portfolio_case: "Portfolio review",
  panel_final: "Panel",
  offer: "Offer",
  accepted: "Accepted",
};

/**
 * How far a job got, 0 (Saved) to 7 (Accepted). A later stage counts as having
 * reached the earlier ones, so a skipped round never lowers a conversion, and
 * a reopened job keeps what it reached.
 */
export function reachedRank(job: FunnelJobRow, stages: FunnelStageRow[]): number {
  if (job.status === "closed" && job.closedReason === "accepted") return REACH_KINDS.length - 1;
  let rank = 0;
  for (const st of stages) {
    if (!st.enteredAt) continue;
    const index = REACH_KINDS.indexOf(st.kind);
    if (index > rank) rank = index;
  }
  return rank;
}

export type ReachRow = {
  kind: StageKind | "accepted";
  label: string;
  reached: number;
  conversion: Conversion | null;
  share: number;
};

export function reachRows(facts: JobFacts[]): ReachRow[] {
  const counts = REACH_KINDS.map((_, index) => facts.filter((f) => f.rank >= index).length);
  const saved = counts[0];
  return REACH_KINDS.map((kind, index) => ({
    kind,
    label: REACH_LABELS[kind],
    reached: counts[index],
    conversion: index === 0 ? null : makeConversion(counts[index], counts[index - 1]),
    share: saved === 0 ? 0 : Math.round((counts[index] / saved) * 100),
  }));
}

/** Below this many jobs entering a step, one job swings the rate too far to call the step weak. */
export const MIN_STEP_JOBS = 3;

/**
 * The step that passed on the smallest share of its jobs, among steps that at
 * least `MIN_STEP_JOBS` jobs entered. The earliest step wins a tie. Null when
 * no step has enough jobs.
 */
export function weakestStep(rows: ReachRow[]): { row: ReachRow; from: ReachRow } | null {
  let weakest: { row: ReachRow; from: ReachRow; rate: number } | null = null;
  for (let index = 1; index < rows.length; index += 1) {
    const row = rows[index];
    const c = row.conversion;
    if (!c || c.den < MIN_STEP_JOBS) continue;
    const rate = c.num / c.den;
    if (!weakest || rate < weakest.rate) weakest = { row, from: rows[index - 1], rate };
  }
  return weakest ? { row: weakest.row, from: weakest.from } : null;
}

export const SOURCE_LABELS: Record<OpportunitySource, string> = {
  url: "Link",
  text: "Pasted text",
  manual: "Added by hand",
  feed: "Feed",
};

/** One source's jobs counted at each stage: `reached[i]` matches `REACH_KINDS[i]`. */
export type SourceReach = { key: OpportunitySource; label: string; reached: number[] };

/** How far the jobs from each source got. A source with no job in the cohort is left out. */
export function reachBySource(facts: JobFacts[]): SourceReach[] {
  const rows: SourceReach[] = [];
  for (const source of OPPORTUNITY_SOURCES) {
    const mine = facts.filter((f) => f.job.source === source);
    if (mine.length === 0) continue;
    rows.push({ key: source, label: SOURCE_LABELS[source], reached: REACH_KINDS.map((_, index) => mine.filter((f) => f.rank >= index).length) });
  }
  return rows;
}
