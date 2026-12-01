import { STAGE_KIND_LIST, type StageKind } from "@/lib/pipeline/kinds";
import { funnelStages } from "@/lib/funnel/labels";
import { CLOSED_REASONS, type ClosedReason } from "@/lib/pipeline/values";
import type { JobFacts } from "./types";

export type CloseRow = { kind: StageKind; label: string; total: number; reasons: Partial<Record<ClosedReason, number>>; line: string };

const KIND_ORDER = [...STAGE_KIND_LIST] as StageKind[];

/** The stage kind a closed job closed at; a job whose stage is gone falls back to how far it got. */
function closedKind(f: JobFacts): StageKind {
  const at = f.stages.find((st) => st.id === f.job.closedStageId);
  if (at) return at.kind;
  return KIND_ORDER[Math.min(f.rank, KIND_ORDER.length - 1)];
}

/** Where closed jobs ended, in column order. Saved reads "Dropped before applying". */
export function closeRows(facts: JobFacts[]): CloseRow[] {
  const byKind = new Map<StageKind, Partial<Record<ClosedReason, number>>>();
  for (const f of facts) {
    if (f.job.status !== "closed" || !f.job.closedReason) continue;
    const kind = closedKind(f);
    const reasons = byKind.get(kind) ?? {};
    reasons[f.job.closedReason] = (reasons[f.job.closedReason] ?? 0) + 1;
    byKind.set(kind, reasons);
  }
  const rows: CloseRow[] = [];
  for (const { kind, label: defaultLabel } of funnelStages()) {
    const reasons = byKind.get(kind);
    if (!reasons) continue;
    const label = kind === "saved" ? "Dropped before applying" : defaultLabel;
    const parts = CLOSED_REASONS.filter((r) => reasons[r]).map((r) => `${reasons[r]} ${r}`);
    const total = CLOSED_REASONS.reduce((sum, r) => sum + (reasons[r] ?? 0), 0);
    rows.push({ kind, label, total, reasons, line: `${label}: ${parts.join(", ")}` });
  }
  return rows;
}
