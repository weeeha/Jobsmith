import type { Db } from "@/lib/db/client";
import { dueDigests } from "@/lib/db/system";
import { scoped, type Scoped } from "@/lib/db/scoped";
import { logFeedError } from "@/lib/feed/log";
import { parseFeedSettings, type FeedSettings } from "@/lib/feed/settings";
import { DEFAULT_TIME_ZONE } from "@/lib/profile";
import { isTimeZone, zonedAt, zonedDate, zonedParts } from "@/lib/time/zone";
import type { ChannelMessage, ChannelTarget } from "./channels/driver";
import { recomputeNextDigest } from "./channel-state";
import { asFoundAllowance, inQuietHours, nextDigestAt, quietEnd } from "./rules";
import { NOTIFY_LIMITS, type NotifyChannelName } from "./values";
import { turnEmailDigestsOff } from "./unsubscribe";
import { recordDelivery, type NotifyDeps } from "./write";

export type DigestItem = { id: string; roleTitle: string; companyName: string; location: string | null; fitScore: number | null };
export type Digest = { subject: string; text: string; html: string; telegramHtml: string; count: number };

const escapeHtml = (value: string) => value.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
const cut = (value: string, max: number) => (value.length > max ? `${value.slice(0, max - 1)}…` : value);
const roles = (n: number) => `${n} new ${n === 1 ? "role" : "roles"}`;

function itemUrl(appUrl: string, id: string): string {
  return `${appUrl.replace(/\/+$/, "")}/feed?item=${id}`;
}

function parts(item: DigestItem): string[] {
  const out = [item.companyName];
  if (item.location) out.push(item.location);
  if (item.fitScore !== null) out.push(String(item.fitScore));
  return out;
}

// The digest in every shape a channel needs (spec 5.11 Message): at most 10 lines, a role cut to 80
// characters, 4,096 characters at most, "and N more" for the rest. It carries no posting text, no fit
// summary and nothing from the resume.
export function buildDigest(items: DigestItem[], appUrl: string): Digest {
  const total = items.length;
  const header = `Jobsmith: ${roles(total)}`;
  const feedUrl = `${appUrl.replace(/\/+$/, "")}/feed`;

  const lineFor = (item: DigestItem) => {
    const role = cut(item.roleTitle, NOTIFY_LIMITS.telegramRoleChars);
    const tail = parts(item).map(escapeHtml).join(" · ");
    return {
      text: [role, ...parts(item)].join(" · "),
      telegram: `<a href="${escapeHtml(itemUrl(appUrl, item.id))}"><b>${escapeHtml(role)}</b></a> · ${tail}`,
      html: `<li><a href="${escapeHtml(itemUrl(appUrl, item.id))}"><strong>${escapeHtml(role)}</strong></a> · ${tail}</li>`,
    };
  };
  const lines = items.map(lineFor);

  // Drop lines from the end until the Telegram text fits; the dropped ones count in "and N more".
  let shown = Math.min(lines.length, NOTIFY_LIMITS.telegramLines);
  const render = (n: number) => {
    const more = total - n;
    return [escapeHtml(header), ...lines.slice(0, n).map((l) => l.telegram), ...(more > 0 ? [`and ${more} more`] : [])].join("\n");
  };
  while (shown > 0 && render(shown).length > NOTIFY_LIMITS.telegramTextMax) shown -= 1;
  const more = total - shown;

  const text = [header, ...lines.slice(0, shown).map((l) => l.text), ...(more > 0 ? [`and ${more} more`] : []), "", `Open Feed: ${feedUrl}`].join("\n");
  const html = `<p>${escapeHtml(header)}</p><ul>${lines.slice(0, shown).map((l) => l.html).join("")}</ul>${
    more > 0 ? `<p>and ${more} more</p>` : ""
  }<p><a href="${escapeHtml(feedUrl)}">Open Feed</a></p>`;
  return { subject: `${roles(total)} on Jobsmith`, text, html, telegramHtml: render(shown), count: total };
}

export type SendReport = { sent: number; skipped: number; failed: number };

function zoneOf(timezone: string | null | undefined): string {
  return timezone && isTimeZone(timezone) ? timezone : DEFAULT_TIME_ZONE;
}

// The first digest slot of the next local day, held sends wait for it (as-found over its ceiling).
function nextDayFirstSlot(now: Date, settings: FeedSettings, timeZone: string): Date | null {
  const today = zonedParts(now, timeZone);
  const dayStart = zonedAt(today.year, today.month, today.day + 1, 0, 0, timeZone);
  return nextDigestAt({
    now: new Date(dayStart.getTime() - 1),
    digestHours: settings.alerts.digestHours,
    quietHours: settings.alerts.quietHours,
    timeZone,
  });
}

async function targetFor(s: Scoped, channel: NotifyChannelName): Promise<ChannelTarget | null> {
  if (channel === "email") {
    const email = await s.profile.accountEmail();
    return email ? { userId: s.userId, email } : null;
  }
  const link = await s.telegramLink.get();
  return link?.status === "linked" && link.chatId ? { userId: s.userId, chatId: link.chatId } : null;
}

// One send on one channel: every batch created after `sent_through`, as one message. The items are
// read now (still new or seen, and primary), so a role the user dealt with in the meantime is left
// out. An empty digest is recorded `skipped` and still moves `sent_through`.
export async function sendChannelDigest(
  s: Scoped,
  channel: NotifyChannelName,
  now: Date,
  deps: NotifyDeps,
  opts: { asFound: boolean },
): Promise<"sent" | "skipped" | "failed" | "none"> {
  const row = await s.notifyChannel.get(channel);
  const driver = deps.drivers[channel];
  if (!row || !driver) return "none";
  const profile = await s.profile.get();
  const settings = parseFeedSettings(profile?.feed);
  const timeZone = zoneOf(profile?.timezone);

  const batches = await s.notification.listCreatedAfter(row.sentThrough, "feed_items");
  if (batches.length === 0) {
    await recomputeNextDigest(s, channel, { settings, now, timeZone });
    return "none";
  }
  const newest = batches[batches.length - 1]!.createdAt;
  const batchIds = batches.map((b) => b.id);
  const itemIds = [...new Set(batches.flatMap((b) => (b.itemIds as string[]) ?? []))];
  const items = (await s.feedItem.getManyByIds(itemIds)).filter(
    (item) => (item.state === "new" || item.state === "seen") && item.duplicateOfId === null,
  );

  if (items.length === 0) {
    await recordDelivery(s, { channel, kind: "digest", notificationIds: batchIds, status: "skipped", attempts: 0 });
    await s.notifyChannel.upsert(channel, { sentThrough: newest, lastErrorCode: null });
    await recomputeNextDigest(s, channel, { settings, now, timeZone });
    return "skipped";
  }

  const target = await targetFor(s, channel);
  if (!target) return "none";
  const digest = buildDigest(items, deps.appUrl);
  const message: ChannelMessage = {
    subject: digest.subject,
    text: digest.text,
    html: digest.html,
    telegramHtml: digest.telegramHtml,
    url: `${deps.appUrl.replace(/\/+$/, "")}/feed`,
  };
  const attempts = (await s.notificationDelivery.countFailedForIds(channel, batchIds)) + 1;
  const result = await driver.send(target, message);

  if (result.ok) {
    await recordDelivery(s, {
      channel,
      kind: "digest",
      notificationIds: batchIds,
      status: "sent",
      attempts,
      providerMessageId: result.data.providerId,
      sentAt: now,
    });
    const today = zonedDate(now, timeZone);
    const allowance = asFoundAllowance(row, now, timeZone, NOTIFY_LIMITS.asFoundPerDay);
    await s.notifyChannel.upsert(channel, {
      sentThrough: newest,
      lastSentAt: now,
      lastErrorCode: null,
      ...(opts.asFound ? { sentDay: today, sentToday: allowance.sentToday + 1 } : {}),
    });
    await recomputeNextDigest(s, channel, { settings, now, timeZone });
    return "sent";
  }

  await recordDelivery(s, { channel, kind: "digest", notificationIds: batchIds, status: "failed", attempts, errorCode: result.code, sentAt: null });
  if (result.code === "notify_blocked") {
    // The user blocked the bot, or the address was rejected: stop sending and say why.
    if (channel === "email") {
      await turnEmailDigestsOff(s);
    } else {
      await s.telegramLink.upsert({ status: "blocked", lastErrorCode: result.code });
    }
    if (channel !== "email") await s.notifyChannel.delete(channel);
    return "failed";
  }
  if (result.code === "notify_rate_limited") {
    // sent_through stays; the next try is past retry_after.
    const wait = Math.max(1, result.retryAfterSeconds ?? 60) + 1;
    await s.notifyChannel.upsert(channel, { nextDigestAt: new Date(now.getTime() + wait * 1000), lastErrorCode: result.code });
    return "failed";
  }
  // Any other error is retried at the next pass; the fifth failed attempt gives up on this digest's
  // slot and waits for the next one, with sent_through where it was.
  const patch: { lastErrorCode: string; nextDigestAt?: Date | null } = { lastErrorCode: result.code };
  if (attempts >= NOTIFY_LIMITS.digestAttemptsMax) {
    patch.nextDigestAt = nextDigestAt({ now, digestHours: settings.alerts.digestHours, quietHours: settings.alerts.quietHours, timeZone });
  }
  await s.notifyChannel.upsert(channel, patch);
  return "failed";
}

// The pass's post step: every due channel gets one message. Cross-user only as far as the ids
// `dueDigests` returns; everything else goes through the user's own scope.
export async function sendDigests(db: Db, now: Date, deps: NotifyDeps): Promise<SendReport> {
  const report: SendReport = { sent: 0, skipped: 0, failed: 0 };
  for (const { userId, channel } of await dueDigests(db, now)) {
    try {
      const s = scoped(db, userId);
      const profile = await s.profile.get();
      const settings = parseFeedSettings(profile?.feed);
      const asFound = channel !== "email" && settings.alerts.telegramMode === "as_found";
      const outcome = await sendChannelDigest(s, channel, now, deps, { asFound });
      if (outcome === "sent") report.sent += 1;
      else if (outcome === "skipped") report.skipped += 1;
      else if (outcome === "failed") report.failed += 1;
    } catch (error) {
      logFeedError(null, error);
      report.failed += 1;
    }
  }
  return report;
}

// As-found (spec 5.11 Timing): at the end of a pass that made a batch, send at once unless quiet
// hours or the 6-a-day ceiling hold it. A held send sets next_digest_at, so the digest step sends
// one message with everything held.
export async function deliverAsFound(s: Scoped, now: Date, deps: NotifyDeps): Promise<void> {
  const profile = await s.profile.get();
  const settings = parseFeedSettings(profile?.feed);
  if (settings.alerts.telegramMode !== "as_found") return;
  const timeZone = zoneOf(profile?.timezone);
  for (const channel of ["telegram", "fake"] as const) {
    const row = await s.notifyChannel.get(channel);
    if (!row) continue;
    const pending = await s.notification.listCreatedAfter(row.sentThrough, "feed_items");
    if (pending.length === 0) continue;
    const hour = zonedParts(now, timeZone).hour;
    if (settings.alerts.quietHours && inQuietHours(hour, settings.alerts.quietHours)) {
      await s.notifyChannel.upsert(channel, { nextDigestAt: quietEnd(now, settings.alerts.quietHours, timeZone) });
      continue;
    }
    if (!asFoundAllowance(row, now, timeZone, NOTIFY_LIMITS.asFoundPerDay).allowed) {
      await s.notifyChannel.upsert(channel, { nextDigestAt: nextDayFirstSlot(now, settings, timeZone) });
      continue;
    }
    await sendChannelDigest(s, channel, now, deps, { asFound: true });
  }
}
