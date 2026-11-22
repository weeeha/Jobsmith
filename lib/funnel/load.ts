import type { Scoped } from "@/lib/db/scoped";
import { DEFAULT_TIME_ZONE, getSearchStartedOn } from "@/lib/profile";
import { isTimeZone } from "@/lib/time/zone";
import { resolveWindow } from "./cohort";
import { buildFunnelReport, type FunnelReport } from "./report";

/**
 * Reads the account's rows (no document text) and builds the page. `windowParam`
 * is the raw `?window=` value; anything unknown falls back to the default.
 */
export async function loadFunnel(s: Scoped, windowParam: string | string[] | undefined, now: Date): Promise<FunnelReport> {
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
  return buildFunnelReport({ now, timeZone, window, searchStartedOn, jobs, stages, lastEventAt, sentKinds });
}
