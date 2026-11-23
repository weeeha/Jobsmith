import type { Scoped } from "@/lib/db/scoped";
import type { FeedSettings } from "@/lib/feed/settings";
import { nextDigestAt } from "./rules";
import type { NotifyChannelName } from "./values";

// The channel Telegram's link stands behind: the real one, or `fake` when only the fake channel is
// configured (decision D13).
export function telegramChannelName(configured: readonly NotifyChannelName[]): NotifyChannelName | null {
  if (configured.includes("telegram")) return "telegram";
  if (configured.includes("fake")) return "fake";
  return null;
}

type SyncInput = {
  settings: FeedSettings;
  telegramLinked: boolean;
  configured: readonly NotifyChannelName[];
  timeZone: string;
  now: Date;
};

async function ensureRow(s: Scoped, channel: NotifyChannelName, nextDigestAt: Date | null) {
  const existing = await s.notifyChannel.get(channel);
  if (existing) return s.notifyChannel.upsert(channel, { nextDigestAt });
  // A new row starts at the newest batch that exists, so turning a channel on never replays old alerts.
  const sentThrough = await s.notification.newestCreatedAt("feed_items");
  return s.notifyChannel.upsert(channel, { nextDigestAt, sentThrough });
}

// A row exists while the user can receive on that channel: Telegram (or fake) while linked and not
// off, email while email digests are on and email is configured. next_digest_at is recomputed here,
// which runs after every send and every settings change.
export async function syncNotifyChannels(s: Scoped, input: SyncInput): Promise<void> {
  const { settings, now, timeZone } = input;
  const slot = () => nextDigestAt({ now, digestHours: settings.alerts.digestHours, quietHours: settings.alerts.quietHours, timeZone });

  const chat = telegramChannelName(input.configured);
  for (const channel of ["telegram", "fake"] as const) {
    if (channel !== chat || !input.telegramLinked || settings.alerts.telegramMode === "off") {
      await s.notifyChannel.delete(channel);
      continue;
    }
    // As-found keeps next_digest_at empty until a send is held.
    await ensureRow(s, channel, settings.alerts.telegramMode === "digest" ? slot() : null);
  }

  if (input.configured.includes("email") && settings.alerts.emailMode === "digest") await ensureRow(s, "email", slot());
  else await s.notifyChannel.delete("email");
}

// After a send: the next slot for a channel in digest mode, none for as-found.
export async function recomputeNextDigest(
  s: Scoped,
  channel: NotifyChannelName,
  input: { settings: FeedSettings; now: Date; timeZone: string },
): Promise<void> {
  const mode = channel === "email" ? input.settings.alerts.emailMode : input.settings.alerts.telegramMode;
  const next =
    mode === "digest"
      ? nextDigestAt({ now: input.now, digestHours: input.settings.alerts.digestHours, quietHours: input.settings.alerts.quietHours, timeZone: input.timeZone })
      : null;
  await s.notifyChannel.upsert(channel, { nextDigestAt: next });
}
