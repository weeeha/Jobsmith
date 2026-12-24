import type { Scoped } from "@/lib/db/scoped";
import { type Result, ok, fail } from "@/lib/result";
import {
  addSource,
  canCheckNow,
  stopTracking,
  trackCompany,
  updateCompanyLink,
  type AddSourceError,
  type AddSourceInput,
  type TrackInput,
} from "./sources";
import { scanSource, type ScanDeps, type ScanReport } from "./scan";
import { HEALTH_REASONS, UNSUPPORTED_MESSAGES, trackResultLine } from "./messages";
import { FEED_LIMITS, TIMING, type UnsupportedCode } from "./values";

// What the Companies actions do, away from the framework so a test can run them on a database
// and a fixture fetch. The server actions in app/(app)/companies/actions.ts only add the session.

export const TRACK_MESSAGES = {
  login_walled: "Jobsmith cannot read LinkedIn. Use the company's own careers page.",
  invalid: "Enter a link that starts with http or https.",
  no_link: "Add a link to this company's jobs.",
  not_found: "That company is no longer there.",
  too_soon: "Checked a moment ago. Try again in a few minutes.",
} as const;

export const trackLimitMessage = (max: number = FEED_LIMITS.companiesPerUser): string =>
  `You track ${max} companies. Stop tracking one to add another.`;

const clock = (at: Date, timeZone: string): string =>
  new Intl.DateTimeFormat("en-GB", { timeZone, hour: "2-digit", minute: "2-digit", hourCycle: "h23" }).format(at);

export type TrackOutcome = { message: string; sourceId: string; report: ScanReport | null };

// The sentence the dialog closes on: the count of the first scan, or why that scan did not read.
async function firstScanLine(s: Scoped, sourceId: string, report: ScanReport, timeZone: string, started = "Tracking started."): Promise<string> {
  if (report.outcome === "unsupported" && report.errorCode) {
    return `${started} ${UNSUPPORTED_MESSAGES[report.errorCode as UnsupportedCode] ?? UNSUPPORTED_MESSAGES.no_link}`;
  }
  if (report.outcome === "failed" || report.outcome === "skipped") {
    const source = await s.feedSource.getById(sourceId);
    const reason = report.errorCode ? (HEALTH_REASONS[report.errorCode] ?? "unreadable answer") : "unreadable answer";
    const retry = source ? clock(source.nextScanAt, timeZone) : "";
    return `${started} The first check failed: ${reason}. Jobsmith will try again at ${retry}.`;
  }
  const matching = (await s.feedItem.countMatchingBySource()).get(sourceId) ?? 0;
  const source = await s.feedSource.getById(sourceId);
  return trackResultLine(source?.listedCount ?? report.listed, matching);
}

export async function runTrackCompany(
  s: Scoped,
  input: TrackInput,
  deps: ScanDeps,
  opts: { now: Date; maxCompanies: number; timeZone: string },
): Promise<Result<TrackOutcome, "login_walled" | "invalid" | "no_link" | "limit" | "not_found">> {
  const tracked = await trackCompany(s, input, opts.now, opts.maxCompanies);
  if (!tracked.ok) {
    return fail(tracked.code, tracked.code === "limit" ? trackLimitMessage(opts.maxCompanies) : TRACK_MESSAGES[tracked.code]);
  }
  // The first scan runs inside the action: 20 seconds, at most 3 detail calls.
  const scanned = await scanSource(
    s,
    tracked.data.sourceId,
    { trigger: "first", now: opts.now, budgetMs: TIMING.firstBudgetMs, maxDetailCalls: TIMING.firstDetailCalls },
    deps,
  );
  if (!scanned.ok) return ok({ message: "Tracking started.", sourceId: tracked.data.sourceId, report: null });
  return ok({ message: await firstScanLine(s, tracked.data.sourceId, scanned.data, opts.timeZone), sourceId: tracked.data.sourceId, report: scanned.data });
}

// "Check now": at most once per 10 minutes per source (decision D7).
export async function runCheckNow(
  s: Scoped,
  sourceId: string,
  deps: ScanDeps,
  opts: { now: Date; timeZone: string },
): Promise<Result<TrackOutcome, "too_soon" | "not_found">> {
  const source = await s.feedSource.getById(sourceId);
  if (!source) return fail("not_found", TRACK_MESSAGES.not_found);
  if (!(await canCheckNow(s, sourceId, opts.now))) return fail("too_soon", TRACK_MESSAGES.too_soon);
  const scanned = await scanSource(
    s,
    sourceId,
    { trigger: "manual", now: opts.now, budgetMs: TIMING.manualBudgetMs, maxDetailCalls: FEED_LIMITS.detailCallsPerSource },
    deps,
  );
  if (!scanned.ok) return fail("not_found", TRACK_MESSAGES.not_found);
  return ok({ message: await firstScanLine(s, sourceId, scanned.data, opts.timeZone), sourceId, report: scanned.data });
}

export async function runEditLink(
  s: Scoped,
  companyId: string,
  link: string,
  deps: ScanDeps,
  opts: { now: Date; timeZone: string },
): Promise<Result<TrackOutcome, "login_walled" | "invalid" | "no_link" | "limit" | "not_found">> {
  const updated = await updateCompanyLink(s, companyId, link, opts.now);
  if (!updated.ok) return fail(updated.code, updated.code === "limit" ? trackLimitMessage() : TRACK_MESSAGES[updated.code]);
  const scanned = await scanSource(
    s,
    updated.data.sourceId,
    { trigger: "first", now: opts.now, budgetMs: TIMING.firstBudgetMs, maxDetailCalls: TIMING.firstDetailCalls },
    deps,
  );
  if (!scanned.ok) return ok({ message: "Link saved.", sourceId: updated.data.sourceId, report: null });
  return ok({ message: await firstScanLine(s, updated.data.sourceId, scanned.data, opts.timeZone), sourceId: updated.data.sourceId, report: scanned.data });
}

export async function runStopTracking(s: Scoped, companyId: string): Promise<Result<{ message: string }, "not_found">> {
  const stopped = await stopTracking(s, companyId);
  if (!stopped.ok) return fail("not_found", TRACK_MESSAGES.not_found);
  return ok({ message: "Stopped tracking." });
}

// Add a feed or preset (Milestone 19), then its first scan inside the action, as tracking does.
export async function runAddSource(
  s: Scoped,
  input: AddSourceInput,
  deps: ScanDeps,
  opts: { now: Date; timeZone: string },
): Promise<Result<TrackOutcome, AddSourceError>> {
  const added = await addSource(s, input, { fetch: deps.fetch, now: opts.now, jsearchKey: deps.jsearchKey });
  if (!added.ok) return added;
  const { sourceId } = added.data;
  const scanned = await scanSource(
    s,
    sourceId,
    { trigger: "first", now: opts.now, budgetMs: TIMING.firstBudgetMs, maxDetailCalls: 0 },
    deps,
  );
  if (!scanned.ok) return ok({ message: "Source added.", sourceId, report: null });
  const line = await firstScanLine(s, sourceId, scanned.data, opts.timeZone, "Source added.");
  return ok({ message: line.startsWith("Source added.") ? line : `Source added. ${line}`, sourceId, report: scanned.data });
}
