import { zonedAt, zonedDate, zonedParts } from "@/lib/time/zone";
import { NOTIFY_LIMITS } from "./values";

export type AlertFacts = {
  state: string;
  duplicateOfId: string | null;
  filterPass: boolean;
  sourceSnoozedUntil: Date | null;
  sourceKind: string;
  notifiedAt: Date | null;
  firstSeenAt: Date;
  fitScore: number | null;
};
export type AlertContext = { now: Date; threshold: number; trackedWithoutScore: boolean };

// Spec 5.11: a new primary item that passes the filters, from a source that is not snoozed, not yet
// notified and first seen within 48 hours, with a score at or above the threshold. A tracked
// company's item with no score alerts when the user allows it; an RSS or preset item never does.
export function eligibleForAlert(item: AlertFacts, ctx: AlertContext): boolean {
  if (item.state !== "new" || item.duplicateOfId !== null || !item.filterPass || item.notifiedAt !== null) return false;
  if (item.sourceSnoozedUntil !== null && item.sourceSnoozedUntil.getTime() > ctx.now.getTime()) return false;
  if (ctx.now.getTime() - item.firstSeenAt.getTime() >= NOTIFY_LIMITS.alertWindowMs) return false;
  if (item.fitScore !== null) return item.fitScore >= ctx.threshold;
  return ctx.trackedWithoutScore && item.sourceKind === "company";
}

export type QuietHours = { start: number; end: number };

// Start inclusive, end exclusive, spanning midnight as written. Equal start and end read as none.
export function inQuietHours(hour: number, quiet: QuietHours | null): boolean {
  if (quiet === null || quiet.start === quiet.end) return false;
  return quiet.start < quiet.end ? hour >= quiet.start && hour < quiet.end : hour >= quiet.start || hour < quiet.end;
}

// The first moment after a quiet period that contains `instant`: the end hour of the same local
// day, or of the next one when the period began the evening before.
export function quietEnd(instant: Date, quiet: QuietHours, timeZone: string): Date {
  const w = zonedParts(instant, timeZone);
  const spans = quiet.start > quiet.end;
  const dayShift = spans && w.hour >= quiet.start ? 1 : 0;
  return zonedAt(w.year, w.month, w.day + dayShift, quiet.end, 0, timeZone);
}

// The next digest instant strictly after `now` (spec 5.11 Timing). Candidates are built for today
// and the next two local days with zonedAt, so a daylight saving change cannot skip or repeat one;
// a slot inside quiet hours moves to the quiet end. Null when there are no digest hours.
export function nextDigestAt(input: {
  now: Date;
  digestHours: number[];
  quietHours: QuietHours | null;
  timeZone: string;
}): Date | null {
  if (input.digestHours.length === 0) return null;
  const today = zonedParts(input.now, input.timeZone);
  let best: Date | null = null;
  for (let day = 0; day <= 2; day += 1) {
    for (const hour of input.digestHours) {
      let candidate = zonedAt(today.year, today.month, today.day + day, hour, 0, input.timeZone);
      if (input.quietHours && inQuietHours(zonedParts(candidate, input.timeZone).hour, input.quietHours)) {
        candidate = quietEnd(candidate, input.quietHours, input.timeZone);
      }
      if (candidate.getTime() > input.now.getTime() && (best === null || candidate < best)) best = candidate;
    }
  }
  return best;
}

// As-found messages per local day (spec 5.11): the count resets when the local date changes.
export function asFoundAllowance(
  row: { sentDay: string | null; sentToday: number },
  now: Date,
  timeZone: string,
  ceiling: number,
): { allowed: boolean; sentToday: number } {
  const sentToday = row.sentDay === zonedDate(now, timeZone) ? row.sentToday : 0;
  return { allowed: sentToday < ceiling, sentToday };
}
