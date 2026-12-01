// Constants and enums of Alerts. The check constraints in lib/db/schema/notify.ts repeat the
// channel, delivery and link lists; tests/unit/notify-values.test.ts compares both.
export const NOTIFY_CHANNEL_NAMES = ["telegram", "email", "fake"] as const;
export type NotifyChannelName = (typeof NOTIFY_CHANNEL_NAMES)[number];

// The set of notification kinds is open (decision D29): Feed writes `feed_items`, later cycles add
// a member (Debrief adds `debrief_ready`). The column has only a length check.
export const NOTIFICATION_KINDS = ["feed_items"] as const;
export type NotificationKind = (typeof NOTIFICATION_KINDS)[number];

export const DELIVERY_KINDS = ["digest", "link_confirm"] as const;
export type DeliveryKind = (typeof DELIVERY_KINDS)[number];
export const DELIVERY_STATUSES = ["sent", "failed", "skipped"] as const;
export type DeliveryStatus = (typeof DELIVERY_STATUSES)[number];
export const LINK_STATUSES = ["pending", "linked", "blocked", "unlinked"] as const;
export type LinkStatus = (typeof LINK_STATUSES)[number];

export const TELEGRAM_UPDATE_MODES = ["poll", "webhook"] as const;
export type TelegramUpdateMode = (typeof TELEGRAM_UPDATE_MODES)[number];
export const WEBHOOK_SECRET_MIN = 32;

export const NOTIFY_LIMITS = {
  titleMax: 120,
  bodyMax: 1000,
  hrefMax: 300,
  itemIdsMax: 50,
  kindMax: 40,
  // A user gets at most one new in-app batch an hour.
  batchSpacingMs: 3_600_000,
  // An item is alerted only within 48 hours of first being seen.
  alertWindowMs: 48 * 3_600_000,
  // At most 6 as-found messages per local day.
  asFoundPerDay: 6,
  // Five failed attempts at one digest record `failed` and move on to the next slot.
  digestAttemptsMax: 5,
  deliveryKeepDays: 30,
  bodyLines: 5,
  telegramLines: 10,
  telegramRoleChars: 80,
  telegramTextMax: 4096,
  linkCodeLength: 8,
  linkCodeTtlMs: 15 * 60_000,
  wrongCodesPerHour: 10,
} as const;

export const DEFAULT_DIGEST_HOURS = [9, 17] as const;
export const DEFAULT_QUIET_HOURS = { start: 21, end: 8 } as const;
// The fake bot's username (decision D13), shown when NOTIFY_CHANNELS includes fake.
export const FAKE_BOT_USERNAME = "jobsmith_fake_bot";
