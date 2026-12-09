import type { Scoped } from "@/lib/db/scoped";
import { parsePreferences } from "@/lib/preferences/schema";
import { DEFAULT_TIME_ZONE, getSearchStartedOn } from "@/lib/profile";
import { isTimeZone } from "@/lib/time/zone";
import { resolveWindow, selectCohort } from "./cohort";
import { buildFunnelReport, type FunnelReport } from "./report";
import type { JobFacts } from "./types";

/** The report plus the cohort it was built from, for a page that lists the jobs behind a number. */
export type FunnelFacts = {
  report: FunnelReport;
  facts: JobFacts[];
  lastEventAt: Map<string, Date>;
  timeZone: string;
  now: Date;
  /** Applications to send each week, or null when no goal is set. */
  weeklyGoal: number | null;
};

/**
 * Reads the account's rows (no document text) and builds the report and its
 * cohort. `windowParam` is the raw `?window=` value; anything unknown falls
 * back to the default.
 */
export async function loadFunnelFacts(s: Scoped, windowParam: string | string[] | undefined, now: Date): Promise<FunnelFacts> {
  const [profile, searchStartedOn, jobs, stages, lastEventAt, sentKinds] = await Promise.all([
    s.profile.get(),
    getSearchStartedOn(s),
    s.opportunity.listForFunnel(),
    s.stage.listForFunnel(),
    s.event.lastOccurredByOpportunity(),
    s.event.listSentDocumentKinds(),
  ]);
  const timeZone = profile?.timezone && isTimeZone(profile.timezone) ? profile.timezone : DEFAULT_TIME_ZONE;
  const window = resolveWindow(windowParam, searchStartedOn);
  const input = { now, timeZone, window, searchStartedOn, jobs, stages, lastEventAt, sentKinds };
  return { report: buildFunnelReport(input), facts: selectCohort(input), lastEventAt, timeZone, now, weeklyGoal: parsePreferences(profile?.preferences).weeklyGoal };
}

/** The report alone. */
export async function loadFunnel(s: Scoped, windowParam: string | string[] | undefined, now: Date): Promise<FunnelReport> {
  return (await loadFunnelFacts(s, windowParam, now)).report;
}
