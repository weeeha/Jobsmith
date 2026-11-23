"use server";

import { revalidatePath } from "next/cache";
import { after } from "next/server";
import { requireUser } from "@/lib/auth/session";
import { scopedFor } from "@/lib/db/scoped";
import { feedFetch } from "@/lib/feed/deps";
import {
  runAddToBoard,
  runDismiss,
  runMarkAllSeen,
  runMarkGroupSeen,
  runRestore,
  runSnooze,
  runStopTrackingCompany,
  type FeedActionResult,
} from "@/lib/feed/item-actions";
import { loadFeed, type FeedPage } from "@/lib/feed/list";
import { openItem, runQueuedScore, scoreThisJob } from "@/lib/feed/open";
import { logFeedError } from "@/lib/feed/log";
import { FEED_COPY } from "@/lib/feed/messages";
import { parseFeedQuery } from "@/lib/feed/query";
import { fitDeps } from "@/lib/fit/deps";
import { scoreSafely } from "@/lib/fit/score-opportunity";

const FAILED: FeedActionResult = { ok: false, message: FEED_COPY.somethingWrong };

function refresh(paths: string[]) {
  for (const path of paths) revalidatePath(path);
}

export async function addToBoardAction(itemId: string): Promise<FeedActionResult<{ slug: string; kind: string }>> {
  const user = await requireUser();
  const s = scopedFor(user.id);
  try {
    const deps = { fetch: feedFetch(), fit: fitDeps(), now: () => new Date() };
    const result = await runAddToBoard(s, itemId, deps);
    if (!result.ok) return { ok: false, message: result.message };
    if (result.data.scoreJob) after(() => scoreSafely(scopedFor(user.id), result.data.opportunityId, deps.fit));
    refresh(["/feed", "/", "/board"]);
    return { ok: true, message: result.message, data: { slug: result.data.slug, kind: result.data.kind } };
  } catch (error) {
    logFeedError(itemId, error);
    return { ok: false, message: FEED_COPY.somethingWrong };
  }
}

export async function dismissAction(itemId: string): Promise<FeedActionResult> {
  const user = await requireUser();
  try {
    const result = await runDismiss(scopedFor(user.id), itemId, new Date());
    if (result.ok) refresh(["/feed", "/"]);
    return result;
  } catch (error) {
    logFeedError(itemId, error);
    return FAILED;
  }
}

export async function restoreAction(itemId: string): Promise<FeedActionResult> {
  const user = await requireUser();
  try {
    const result = await runRestore(scopedFor(user.id), itemId, new Date());
    if (result.ok) refresh(["/feed", "/"]);
    return result;
  } catch (error) {
    logFeedError(itemId, error);
    return FAILED;
  }
}

export async function markGroupSeenAction(group: { companyId: string } | { sourceId: string }): Promise<FeedActionResult<{ count: number }>> {
  const user = await requireUser();
  try {
    const result = await runMarkGroupSeen(scopedFor(user.id), group, new Date());
    refresh(["/feed", "/"]);
    return result;
  } catch (error) {
    logFeedError(null, error);
    return { ok: false, message: FEED_COPY.somethingWrong };
  }
}

export async function markAllSeenAction(): Promise<FeedActionResult<{ count: number }>> {
  const user = await requireUser();
  try {
    const result = await runMarkAllSeen(scopedFor(user.id), new Date());
    refresh(["/feed", "/"]);
    return result;
  } catch (error) {
    logFeedError(null, error);
    return { ok: false, message: FEED_COPY.somethingWrong };
  }
}

export async function snoozeSourceAction(sourceId: string, days: number): Promise<FeedActionResult<{ until: Date }>> {
  const user = await requireUser();
  try {
    const result = await runSnooze(scopedFor(user.id), sourceId, days, new Date());
    if (result.ok) refresh(["/feed", "/"]);
    return result;
  } catch (error) {
    logFeedError(sourceId, error);
    return { ok: false, message: FEED_COPY.somethingWrong };
  }
}

export async function stopTrackingFromFeedAction(companyId: string): Promise<FeedActionResult> {
  const user = await requireUser();
  try {
    const result = await runStopTrackingCompany(scopedFor(user.id), companyId);
    if (result.ok) refresh(["/feed", "/", "/companies"]);
    return result;
  } catch (error) {
    logFeedError(null, error);
    return FAILED;
  }
}

// "Show more": the next 200 from the cursor, for the query the page was opened with.
export async function loadMoreAction(search: string): Promise<FeedPage | null> {
  const user = await requireUser();
  try {
    const params: Record<string, string | string[]> = {};
    for (const [key, value] of new URLSearchParams(search)) {
      const existing = params[key];
      params[key] = existing === undefined ? value : Array.isArray(existing) ? [...existing, value] : [existing, value];
    }
    return await loadFeed(scopedFor(user.id), parseFeedQuery(params), new Date());
  } catch (error) {
    logFeedError(null, error);
    return null;
  }
}

// Opening the sheet: marks the item seen, fetches a missing body, and queues scoring after the
// response for an eligible unscored item (the sheet then polls at the fit card's rhythm).
export async function openItemAction(itemId: string): Promise<FeedActionResult<{ queued: boolean }>> {
  const user = await requireUser();
  try {
    const fit = fitDeps();
    const result = await openItem(scopedFor(user.id), itemId, { fetch: feedFetch(), fit, now: () => new Date() });
    if (!result.ok) return { ok: false, message: result.message };
    if (result.data.queued) after(() => runQueuedScore(scopedFor(user.id), itemId, fit, scopedFor(user.id).db));
    refresh(["/"]);
    return { ok: true, message: "", data: { queued: result.data.queued } };
  } catch (error) {
    logFeedError(itemId, error);
    return { ok: false, message: FEED_COPY.somethingWrong };
  }
}

// "Score this job": awaited, because the button shows the result.
export async function scoreThisJobAction(itemId: string): Promise<FeedActionResult<{ status: string; reason: string | null }>> {
  const user = await requireUser();
  try {
    const s = scopedFor(user.id);
    const result = await scoreThisJob(s, itemId, fitDeps(), s.db);
    if (!result.ok) return { ok: false, message: result.message };
    revalidatePath("/feed");
    return { ok: true, message: "", data: { status: result.data.status, reason: result.data.reason } };
  } catch (error) {
    logFeedError(itemId, error);
    return { ok: false, message: FEED_COPY.somethingWrong };
  }
}
