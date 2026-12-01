import type { StageKind } from "@/lib/pipeline/kinds";
import type { ClosedReason } from "@/lib/pipeline/values";
import { wholeDays } from "./median";
import { REACH_KINDS, REACH_LABELS } from "./reach";
import type { JobFacts } from "./types";

export type CompanyRow = {
  companyId: string;
  name: string;
  jobs: number;
  furthest: StageKind | "accepted";
  furthestLabel: string;
  active: number;
  closed: Partial<Record<ClosedReason, number>>;
  daysActive: number;
};

/**
 * One row per company, most jobs first, then by name. Days active run from the
 * earliest job start to now when any job is still active, else to the latest close.
 */
export function companyRows(facts: JobFacts[], now: Date): CompanyRow[] {
  const groups = new Map<string, JobFacts[]>();
  for (const f of facts) {
    const list = groups.get(f.job.companyId);
    if (list) list.push(f);
    else groups.set(f.job.companyId, [f]);
  }
  const rows: CompanyRow[] = [];
  for (const [companyId, list] of groups) {
    const rank = Math.max(...list.map((f) => f.rank));
    const furthest = REACH_KINDS[rank];
    const active = list.filter((f) => f.job.status === "active").length;
    const closed: Partial<Record<ClosedReason, number>> = {};
    let latestClose: Date | null = null;
    for (const f of list) {
      if (f.job.status !== "closed") continue;
      if (f.job.closedReason) closed[f.job.closedReason] = (closed[f.job.closedReason] ?? 0) + 1;
      if (f.job.closedAt && (!latestClose || f.job.closedAt > latestClose)) latestClose = f.job.closedAt;
    }
    const start = list.reduce((a, f) => (f.startedAt < a ? f.startedAt : a), list[0].startedAt);
    const end = active > 0 || !latestClose ? now : latestClose;
    rows.push({
      companyId,
      name: list[0].job.companyName,
      jobs: list.length,
      furthest,
      furthestLabel: REACH_LABELS[furthest],
      active,
      closed,
      daysActive: wholeDays(start, end),
    });
  }
  return rows.sort((a, b) => b.jobs - a.jobs || a.name.localeCompare(b.name));
}
