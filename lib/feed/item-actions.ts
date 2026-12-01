import type { Scoped } from "@/lib/db/scoped";
import { dismissItem, markAllSeen, markGroupSeen, restoreItem } from "./items";
import { FEED_COPY, markedSeenLine } from "./messages";
import { saveFeedItem, type SaveDeps, type SaveOutcome } from "./save";
import { snoozeSource, stopTracking } from "./sources";

// The logic behind the Feed actions, so tests run it on a database with no session.
export type FeedActionResult<T = Record<string, never>> = { ok: true; message: string; data: T } | { ok: false; message: string };

export async function runAddToBoard(s: Scoped, itemId: string, deps: SaveDeps): Promise<FeedActionResult<SaveOutcome>> {
  const result = await saveFeedItem(s, itemId, deps);
  if (!result.ok) return { ok: false, message: result.message };
  return {
    ok: true,
    message: result.data.kind === "already_on_board" ? FEED_COPY.alreadyOnBoard : FEED_COPY.added,
    data: result.data,
  };
}

export async function runDismiss(s: Scoped, itemId: string, now: Date): Promise<FeedActionResult> {
  const result = await dismissItem(s, itemId, now);
  return result.ok ? { ok: true, message: FEED_COPY.dismissed, data: {} } : { ok: false, message: result.message };
}

export async function runRestore(s: Scoped, itemId: string, now: Date): Promise<FeedActionResult> {
  const result = await restoreItem(s, itemId, now);
  return result.ok ? { ok: true, message: FEED_COPY.restored, data: {} } : { ok: false, message: result.message };
}

export async function runMarkGroupSeen(
  s: Scoped,
  group: { companyId: string } | { sourceId: string },
  now: Date,
): Promise<FeedActionResult<{ count: number }>> {
  const count = await markGroupSeen(s, group, now);
  return { ok: true, message: markedSeenLine(count), data: { count } };
}

export async function runMarkAllSeen(s: Scoped, now: Date): Promise<FeedActionResult<{ count: number }>> {
  const count = await markAllSeen(s, now);
  return { ok: true, message: markedSeenLine(count), data: { count } };
}

export async function runSnooze(s: Scoped, sourceId: string, days: number, now: Date): Promise<FeedActionResult<{ until: Date }>> {
  const result = await snoozeSource(s, sourceId, days, now);
  return result.ok ? { ok: true, message: "Snoozed.", data: { until: result.data.until } } : { ok: false, message: result.message };
}

export async function runStopTrackingCompany(s: Scoped, companyId: string): Promise<FeedActionResult> {
  const result = await stopTracking(s, companyId);
  return result.ok ? { ok: true, message: "Stopped tracking.", data: {} } : { ok: false, message: result.message };
}
