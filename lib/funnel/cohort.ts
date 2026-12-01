import { addZonedDays, zonedAt } from "@/lib/time/zone";
import { reachedRank } from "./reach";
import type { FunnelInput, FunnelJobRow, FunnelStageRow, FunnelWindow, JobFacts } from "./types";

const WINDOWS: readonly FunnelWindow[] = ["search", "90d", "all"];

/** The window a page asks for. Default: since the search began when a date is set, else 90 days. */
export function resolveWindow(param: string | string[] | undefined, searchStartedOn: string | null): FunnelWindow {
  const fallback: FunnelWindow = searchStartedOn ? "search" : "90d";
  if (typeof param !== "string" || !WINDOWS.includes(param as FunnelWindow)) return fallback;
  if (param === "search" && !searchStartedOn) return "90d";
  return param as FunnelWindow;
}

/** Day boundaries are local midnight in the profile zone; `from` null means no start. */
export function windowBounds(
  window: FunnelWindow,
  now: Date,
  timeZone: string,
  searchStartedOn: string | null,
): { from: Date | null; to: Date } {
  if (window === "all") return { from: null, to: now };
  if (window === "search" && searchStartedOn) {
    const [year, month, day] = searchStartedOn.split("-").map(Number);
    return { from: zonedAt(year, month, day, 0, 0, timeZone), to: now };
  }
  return { from: addZonedDays(now, -90, timeZone, 0), to: now };
}

/** The earliest entered_at among the stages, else created_at: an imported job keeps its own date. */
export function jobStart(job: FunnelJobRow, stages: FunnelStageRow[]): Date {
  let earliest: Date | null = null;
  for (const st of stages) {
    if (st.enteredAt && (!earliest || st.enteredAt < earliest)) earliest = st.enteredAt;
  }
  return earliest ?? job.createdAt;
}

/** Every job that started inside the window, with its stages in column order. */
export function selectCohort(input: FunnelInput): JobFacts[] {
  const { from } = windowBounds(input.window, input.now, input.timeZone, input.searchStartedOn);
  const byJob = new Map<string, FunnelStageRow[]>();
  for (const st of input.stages) {
    const list = byJob.get(st.opportunityId);
    if (list) list.push(st);
    else byJob.set(st.opportunityId, [st]);
  }
  const facts: JobFacts[] = [];
  for (const job of input.jobs) {
    const stages = (byJob.get(job.id) ?? []).slice().sort((a, b) => a.position - b.position);
    const startedAt = jobStart(job, stages);
    if (from && startedAt < from) continue;
    facts.push({ job, stages, startedAt, rank: reachedRank(job, stages) });
  }
  return facts;
}
