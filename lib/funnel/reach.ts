import { STAGE_KINDS, type StageKind } from "@/lib/pipeline/kinds";
import { makeConversion, type Conversion, type FunnelJobRow, type FunnelStageRow, type JobFacts } from "./types";

export const REACH_KINDS: readonly (StageKind | "accepted")[] = [...STAGE_KINDS.map((k) => k.kind), "accepted"];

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
