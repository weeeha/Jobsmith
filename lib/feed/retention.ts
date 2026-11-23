import type { Scoped } from "@/lib/db/scoped";
import { FEED_LIMITS } from "./values";

const DAY_MS = 86_400_000;

export type RetentionReport = { deletedItems: number; clearedBodies: number; deletedScanRuns: number; deletedDeliveries: number };

// Runs at the end of each user's work in a pass, at most 500 rows per query
// (spec 5.3). A backlog drains over several passes. Notification deliveries
// join it in Milestone 18.
export async function runRetention(s: Scoped, now: Date): Promise<RetentionReport> {
  const limit = FEED_LIMITS.retentionRowsPerRun;
  const itemCutoff = new Date(now.getTime() - FEED_LIMITS.retentionDays * DAY_MS);
  const runCutoff = new Date(now.getTime() - FEED_LIMITS.scanRunKeepDays * DAY_MS);

  const doomed = await s.feedItem.listRetentionCandidates(itemCutoff, limit);
  const deletedItems = await s.feedItem.deleteByIds(doomed);
  const clearedBodies = await s.feedItem.clearPostingMd(limit);
  const deletedScanRuns = await s.scanRun.deleteOlderThan(runCutoff, limit);
  // Notification deliveries are a log, kept 30 days.
  const deletedDeliveries = await s.notificationDelivery.deleteOlderThan(new Date(now.getTime() - FEED_LIMITS.deliveryKeepDays * DAY_MS));
  return { deletedItems, clearedBodies, deletedScanRuns, deletedDeliveries };
}
