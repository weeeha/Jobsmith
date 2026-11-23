import type { Db } from "@/lib/db/client";
import type { Scoped } from "@/lib/db/scoped";
import type { FitDeps } from "@/lib/fit/deps";
import { fail, ok, type Result } from "@/lib/result";
import { markSeen } from "./items";
import { logFeedError } from "./log";
import { fetchBody, type SaveDeps } from "./save";
import { itemScoreBlock, scoreItem, type ScoreItemResult } from "./score";

// Opening an item (spec 5.6): marks it seen, fetches a missing body once, and when the item is
// eligible and unscored queues it for scoring. The caller runs `runQueuedScore` after the response.
export async function openItem(
  s: Scoped,
  itemId: string,
  deps: SaveDeps,
): Promise<Result<{ queued: boolean }, "not_found">> {
  let item = await s.feedItem.getById(itemId);
  if (!item) return fail("not_found", "That role is no longer in your feed.");
  await markSeen(s, itemId, deps.now());
  if (item.postingMd === null || item.postingMd.trim() === "") {
    await fetchBody(s, item, deps);
    item = (await s.feedItem.getById(itemId)) ?? item;
  }
  // Only an unscored item is scored on open; a miss waits for the tap, a capped or failed one is not retried by a look.
  if (item.fitStatus !== "none") return ok({ queued: false });
  if ((await itemScoreBlock(s, item, deps.fit.ai, false)) !== null) return ok({ queued: false });
  await s.feedItem.update(itemId, { fitStatus: "pending" });
  return ok({ queued: true });
}

// The after() half of openItem. Never throws, never leaves the item pending.
export async function runQueuedScore(s: Scoped, itemId: string, fit: FitDeps, db: Db): Promise<ScoreItemResult | null> {
  try {
    return await scoreItem(s, itemId, fit, { now: fit.now(), force: false, db });
  } catch (error) {
    logFeedError(itemId, error);
    await s.feedItem.update(itemId, { fitStatus: "failed" }).catch(() => undefined);
    return null;
  }
}

// "Score this job": awaited, forced past the filters, still under the cap.
export async function scoreThisJob(
  s: Scoped,
  itemId: string,
  fit: FitDeps,
  db: Db,
): Promise<Result<ScoreItemResult, "not_found" | "not_ready">> {
  const item = await s.feedItem.getById(itemId);
  if (!item) return fail("not_found", "That role is no longer in your feed.");
  const block = await itemScoreBlock(s, item, fit.ai, true);
  if (block !== null) return fail("not_ready", "This role cannot be scored right now.");
  try {
    return ok(await scoreItem(s, itemId, fit, { now: fit.now(), force: true, db }));
  } catch (error) {
    logFeedError(itemId, error);
    await s.feedItem.update(itemId, { fitStatus: "failed" }).catch(() => undefined);
    return ok({ status: "failed", reason: null });
  }
}
