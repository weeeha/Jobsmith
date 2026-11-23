import type { Scoped } from "@/lib/db/scoped";
import type { NotificationDeliveryFields } from "@/lib/db/scoped/notification-delivery";
import { fail, ok, type Result } from "@/lib/result";
import type { ChannelDriver } from "./channels/driver";
import type { NotifyConfig } from "./config";
import { NOTIFY_LIMITS, type NotificationKind, type NotifyChannelName } from "./values";

export type NotifyInput = { kind: NotificationKind; title: string; body: string; href: string; itemIds: string[]; now: Date };
export type NotifyDeps = {
  config: NotifyConfig;
  drivers: Partial<Record<NotifyChannelName, ChannelDriver>>;
  now: () => Date;
  appUrl: string;
};

const clip = (value: string, max: number) => (value.length > max ? value.slice(0, max) : value);

// The only writer of notifications (spec 3). Title, body and the id list are clipped to their limits;
// an href that is not an app path is refused. Channels never send from here: a digest is computed
// from items at send time (lib/notify/digest.ts), so a notification is only the in-app batch.
export async function notify(s: Scoped, input: NotifyInput, deps: NotifyDeps): Promise<Result<{ notificationId: string }, "invalid">> {
  void deps;
  if (!input.href.startsWith("/") || input.href.length > NOTIFY_LIMITS.hrefMax) return fail("invalid", "That link is not an app path.");
  const title = clip(input.title.trim(), NOTIFY_LIMITS.titleMax);
  if (title === "") return fail("invalid", "A notification needs a title.");
  const row = await s.notification.insert({
    kind: input.kind,
    title,
    body: clip(input.body, NOTIFY_LIMITS.bodyMax),
    href: input.href,
    itemIds: input.itemIds.slice(0, NOTIFY_LIMITS.itemIdsMax),
    createdAt: input.now,
  });
  return ok({ notificationId: row.id });
}

// The only insert into notification_delivery: one row per attempt, after the attempt.
export async function recordDelivery(s: Scoped, row: NotificationDeliveryFields): Promise<string> {
  return (await s.notificationDelivery.insert(row)).id;
}
