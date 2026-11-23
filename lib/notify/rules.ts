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
