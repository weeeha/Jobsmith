import type { Scoped } from "@/lib/db/scoped";
import { parseFeedSettings } from "@/lib/feed/settings";
import { parsePreferences } from "@/lib/preferences/schema";
import { eligibleForAlert } from "./rules";
import { batchTitle } from "./messages";
import { NOTIFY_LIMITS } from "./values";
import { notify, type NotifyDeps } from "./write";

export { batchTitle } from "./messages";

// One in-app batch from the items a pass found (spec 5.11): at most one new batch an hour, at most
// 50 ids, and every item in it is marked notified so none alerts twice. The body lists up to 5
// "Role · Company" lines. Null when nothing is eligible or the hour has not passed.
export async function createInAppBatch(
  s: Scoped,
  now: Date,
  deps: NotifyDeps,
): Promise<{ notificationId: string; count: number } | null> {
  const newest = await s.notification.newestCreatedAt("feed_items");
  if (newest && now.getTime() - newest.getTime() < NOTIFY_LIMITS.batchSpacingMs) return null;

  const profile = await s.profile.get();
  const settings = parseFeedSettings(profile?.feed);
  const preferences = parsePreferences(profile?.preferences);
  const ctx = {
    now,
    threshold: settings.alerts.threshold ?? preferences.scoreThreshold,
    trackedWithoutScore: settings.alerts.trackedWithoutScore,
  };
  const since = new Date(now.getTime() - NOTIFY_LIMITS.alertWindowMs);
  const eligible = (await s.feedItem.listAlertCandidates(since))
    .filter((item) => eligibleForAlert(item, ctx))
    .slice(0, NOTIFY_LIMITS.itemIdsMax);
  if (eligible.length === 0) return null;

  const companies = new Set(eligible.map((item) => item.companyName.trim().toLowerCase())).size;
  const body = eligible
    .slice(0, NOTIFY_LIMITS.bodyLines)
    .map((item) => `${item.roleTitle} · ${item.companyName}`)
    .join("\n");
  const result = await s.transaction(async (tx) => {
    const made = await notify(
      tx,
      { kind: "feed_items", title: batchTitle(eligible.length, companies), body, href: "/feed", itemIds: eligible.map((i) => i.id), now },
      deps,
    );
    if (made.ok) await tx.feedItem.markNotified(eligible.map((i) => i.id), now);
    return made;
  });
  return result.ok ? { notificationId: result.data.notificationId, count: eligible.length } : null;
}
