import type { ReportJobRow } from "@/lib/db/scoped";
import { wholeDays } from "@/lib/funnel/median";
import { REACH_KINDS, REACH_LABELS } from "@/lib/funnel/reach";
import type { JobFacts } from "@/lib/funnel/types";
import type { StageKind } from "@/lib/pipeline/kinds";
import type { ClosedReason } from "@/lib/pipeline/values";

/** One job as a report lists it: enough to name it, link it and say where it stands. */
export type JobLine = {
  id: string;
  slug: string;
  roleTitle: string;
  companyName: string;
  companyId: string;
  /** The stage the job is in now, or the furthest it got when that stage is gone. */
  stageLabel: string;
  closedReason: ClosedReason | null;
};

function currentLabel(f: JobFacts): string {
  const current = f.stages.find((st) => st.id === f.job.currentStageId);
  return REACH_LABELS[current ? current.kind : REACH_KINDS[f.rank]];
}

/**
 * The facts as lines, in the facts' order. A job with no title row (deleted
 * between the two reads) is left out.
 */
export function jobLines(facts: JobFacts[], titles: ReportJobRow[]): JobLine[] {
  const byId = new Map(titles.map((t) => [t.id, t]));
  const lines: JobLine[] = [];
  for (const f of facts) {
    const title = byId.get(f.job.id);
    if (!title) continue;
    lines.push({
      id: f.job.id,
      slug: title.slug,
      roleTitle: title.roleTitle,
      companyName: f.job.companyName,
      companyId: f.job.companyId,
      stageLabel: currentLabel(f),
      closedReason: f.job.status === "closed" ? f.job.closedReason : null,
    });
  }
  return lines;
}

/** The jobs that got at least as far as `rank` (0 Saved to 7 Accepted), furthest first, then by company. */
export function reachedAtLeast(facts: JobFacts[], rank: number): JobFacts[] {
  return facts
    .filter((f) => f.rank >= rank)
    .sort((a, b) => b.rank - a.rank || a.job.companyName.localeCompare(b.job.companyName));
}

/** Closed jobs, the latest close first. */
export function closedFacts(facts: JobFacts[]): JobFacts[] {
  return facts
    .filter((f) => f.job.status === "closed" && f.job.closedReason !== null)
    .sort((a, b) => (b.job.closedAt?.getTime() ?? 0) - (a.job.closedAt?.getTime() ?? 0));
}

export type StageWait = { fact: JobFacts; days: number; stillHere: boolean };

/**
 * The jobs that spent the longest in a stage kind. A stage ends at its
 * completion, else at the close of a job that closed there; an active job's
 * current stage counts up to `now` and is marked as still here.
 */
export function slowestInStage(facts: JobFacts[], kind: StageKind, now: Date, limit: number): StageWait[] {
  const waits: StageWait[] = [];
  for (const fact of facts) {
    let longest: StageWait | null = null;
    for (const st of fact.stages) {
      if (st.kind !== kind || !st.enteredAt) continue;
      let end: Date | null = st.completedAt;
      if (!end && fact.job.status === "closed" && fact.job.closedStageId === st.id) end = fact.job.closedAt;
      const stillHere = !end && fact.job.status === "active" && fact.job.currentStageId === st.id;
      if (!end && !stillHere) continue;
      const days = wholeDays(st.enteredAt, end ?? now);
      if (!longest || days > longest.days) longest = { fact, days, stillHere };
    }
    if (longest) waits.push(longest);
  }
  return waits.sort((a, b) => b.days - a.days || a.fact.job.companyName.localeCompare(b.fact.job.companyName)).slice(0, limit);
}

/** The latest thing that happened at each company: its jobs' last events, else the day a job started. */
export function lastActivity(facts: JobFacts[], lastEventAt: Map<string, Date>): Map<string, Date> {
  const out = new Map<string, Date>();
  for (const f of facts) {
    const at = lastEventAt.get(f.job.id) ?? f.startedAt;
    const known = out.get(f.job.companyId);
    if (!known || at > known) out.set(f.job.companyId, at);
  }
  return out;
}

/** The stage a closed job closed at; a job whose stage is gone falls back to how far it got. */
export function closedAtLabel(f: JobFacts): string {
  const at = f.stages.find((st) => st.id === f.job.closedStageId);
  return REACH_LABELS[at ? at.kind : REACH_KINDS[f.rank]];
}
